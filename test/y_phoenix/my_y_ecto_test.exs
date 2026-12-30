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

  test "persistence binds the stored document and returns its state" do
    push_and_store(LocalDoc.new(), "bind", "stored")

    assert {doc, %{}} = EctoPersistence.bind(%{}, "bind", LocalDoc.new())
    assert LocalDoc.Array.to_list(doc, @array) == ["stored"]
  end
end
