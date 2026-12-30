defmodule YPhoenix.YEctoTest do
  use YPhoenix.DataCase, async: true

  import ExUnit.CaptureLog

  alias Yex.LocalDoc
  alias YPhoenix.EctoPersistence
  alias YPhoenix.MyYEcto
  alias YPhoenix.YjsWritings

  @array LocalDoc.array("array")

  defp push_and_store(doc, doc_name, value) do
    {doc, update} =
      LocalDoc.transaction_with_update(doc, &LocalDoc.Array.push(&1, @array, value))

    {:ok, _} = MyYEcto.insert_update(doc_name, update)
    doc
  end

  test "restores the document from its stored updates" do
    Enum.reduce(1..1000, MyYEcto.get_y_doc("test"), fn _, doc ->
      push_and_store(doc, "test", "test")
    end)

    # the first load flushes the updates, the second one reads what was flushed
    for _ <- 1..2 do
      doc = MyYEcto.get_y_doc("test")
      assert LocalDoc.Array.to_list(doc, @array) == List.duplicate("test", 1000)
    end
  end

  test "flushing replaces the older updates and stores the state vector" do
    Enum.reduce(1..401, LocalDoc.new(), fn i, doc -> push_and_store(doc, "flush", i) end)

    an_hour_ago = DateTime.utc_now(:second) |> DateTime.add(-3600)
    Repo.update_all(YjsWritings, set: [inserted_at: an_hour_ago])
    push_and_store(MyYEcto.get_y_doc("flush"), "flush", 402)

    doc = MyYEcto.get_y_doc("flush")
    assert Enum.map(LocalDoc.Array.to_list(doc, @array), &trunc/1) == Enum.to_list(1..402)
    assert MyYEcto.get_state_vector("flush")
    assert Repo.aggregate(YjsWritings, :count) < 402
  end

  test "reads updates stored by Yex.Doc" do
    old = Yex.Doc.new()
    Yex.Array.push(Yex.Doc.get_array(old, "array"), "stored")
    {:ok, _} = MyYEcto.insert_update("yrs", Yex.encode_state_as_update!(old))

    assert LocalDoc.Array.to_list(MyYEcto.get_y_doc("yrs"), @array) == ["stored"]
  end

  test "skips a stored update that cannot be read" do
    push_and_store(LocalDoc.new(), "broken", "kept")
    {:ok, _} = MyYEcto.insert_update("broken", <<255>>)

    log =
      capture_log(fn ->
        assert LocalDoc.Array.to_list(MyYEcto.get_y_doc("broken"), @array) == ["kept"]
      end)

    assert log =~ "Skipped stored update"
  end

  test "loading does not keep replaced content in memory" do
    Enum.reduce(1..300, LocalDoc.new(), fn i, doc ->
      {doc, update} =
        LocalDoc.transaction_with_update(doc, fn doc ->
          doc = if i > 1, do: LocalDoc.Array.delete(doc, @array, 0, 1), else: doc
          LocalDoc.Array.push(doc, @array, %{"points" => Enum.map(1..500, &[&1 * 1.5, i * 0.5])})
        end)

      {:ok, _} = MyYEcto.insert_update("replaced", update)
      doc
    end)

    # The process is killed when its heap grows beyond the limit
    max_words = div(20 * 1024 * 1024, :erlang.system_info(:wordsize))

    task =
      Task.async(fn ->
        Process.flag(:max_heap_size, %{size: max_words, kill: true, error_logger: false})
        length(LocalDoc.Array.to_list(MyYEcto.get_y_doc("replaced"), @array))
      end)

    Process.unlink(task.pid)
    assert {:ok, 1} = Task.yield(task, 30_000)
  end

  test "flushes a few large updates whose content was replaced" do
    Enum.reduce(1..4, LocalDoc.new(), fn i, doc ->
      {doc, update} =
        LocalDoc.transaction_with_update(doc, fn doc ->
          doc = if i > 1, do: LocalDoc.Array.delete(doc, @array, 0, 1), else: doc
          LocalDoc.Array.push(doc, @array, String.duplicate("#{i}", 600_000))
        end)

      {:ok, _} = MyYEcto.insert_update("large", update)
      doc
    end)

    for _ <- 1..2 do
      doc = MyYEcto.get_y_doc("large")
      assert LocalDoc.Array.to_list(doc, @array) == [String.duplicate("4", 600_000)]
      assert [%{version: :v1}] = Repo.all_by(YjsWritings, docName: "large", version: :v1)
    end
  end

  test "persistence binds the stored document and returns its state" do
    push_and_store(LocalDoc.new(), "bind", "stored")

    assert {doc, %{}} = EctoPersistence.bind(%{}, "bind", LocalDoc.new())
    assert LocalDoc.Array.to_list(doc, @array) == ["stored"]
  end
end
