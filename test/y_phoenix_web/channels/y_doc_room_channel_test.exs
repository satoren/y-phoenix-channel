defmodule YPhoenixWeb.YDocRoomChannelTest do
  use YPhoenixWeb.ChannelCase

  alias Yex.{LocalAwareness, LocalDoc, LocalDocServer, LocalSync}

  setup do
    # Initialize Syn scopes for tests
    :syn.add_node_to_scopes([:doc_servers])

    {:ok, _, socket} =
      YPhoenixWeb.UserSocket
      |> socket("user_id", %{some: :assign})
      |> subscribe_and_join(YPhoenixWeb.YDocRoomChannel, "y_doc_room:lobby")

    on_exit(fn ->
      # Clean up Syn registrations after test
      # Note: Syn automatically cleans up when processes terminate
      :ok
    end)

    %{socket: socket}
  end

  test "join creates a socket and starts DocServer via Syn", %{socket: socket} do
    assert socket.assigns.doc_name == "lobby"
    assert is_pid(socket.assigns.doc_pid)

    # Verify the DocServer is registered in Syn
    case :syn.lookup(:doc_servers, "lobby") do
      {pid, _metadata} -> assert pid == socket.assigns.doc_pid
      :undefined -> flunk("DocServer not found in Syn registry")
    end
  end

  test "multiple joins to same document reuse the same DocServer" do
    # First connection
    {:ok, _, socket1} =
      YPhoenixWeb.UserSocket
      |> socket("user_1", %{})
      |> subscribe_and_join(YPhoenixWeb.YDocRoomChannel, "y_doc_room:shared_doc")

    pid1 = socket1.assigns.doc_pid

    # Second connection to same document
    {:ok, _, socket2} =
      YPhoenixWeb.UserSocket
      |> socket("user_2", %{})
      |> subscribe_and_join(YPhoenixWeb.YDocRoomChannel, "y_doc_room:shared_doc")

    pid2 = socket2.assigns.doc_pid

    # Both should reference the same DocServer process
    assert pid1 == pid2
  end

  test "join with different documents creates separate DocServers" do
    {:ok, _, socket1} =
      YPhoenixWeb.UserSocket
      |> socket("user_1", %{})
      |> subscribe_and_join(YPhoenixWeb.YDocRoomChannel, "y_doc_room:doc_1")

    {:ok, _, socket2} =
      YPhoenixWeb.UserSocket
      |> socket("user_2", %{})
      |> subscribe_and_join(YPhoenixWeb.YDocRoomChannel, "y_doc_room:doc_2")

    # Different documents should have different PIDs
    assert socket1.assigns.doc_pid != socket2.assigns.doc_pid
    assert socket1.assigns.doc_name == "doc_1"
    assert socket2.assigns.doc_name == "doc_2"
  end

  describe "yjs messages" do
    @text LocalDoc.text("text")

    defp insert_message(text) do
      LocalDoc.new()
      |> LocalDoc.Text.insert(@text, 0, text)
      |> LocalDoc.encode_state_as_update!()
      |> then(&LocalSync.encode!({:sync, {:sync_update, &1}}))
    end

    defp join_room(topic) do
      {:ok, _, socket} =
        YPhoenixWeb.UserSocket
        |> socket("user", %{})
        |> subscribe_and_join(YPhoenixWeb.YDocRoomChannel, topic)

      socket
    end

    test "sync step 1 is answered with the document" do
      socket = join_room("y_doc_room:sync_step1")
      push(socket, "yjs", {:binary, insert_message("Hello")})

      step1 = {:sync, {:sync_step1, LocalDoc.encode_state_vector(LocalDoc.new())}}
      push(socket, "yjs_sync", {:binary, LocalSync.encode!(step1)})

      # the reply starts with sync step 2 (0, 1); the update sent above is not echoed back
      assert_push "yjs", {:binary, <<0, 1, _::binary>> = reply}
      {:ok, {:sync, {:sync_step2, update}}} = LocalSync.decode(reply)
      {:ok, doc} = LocalDoc.apply_update(LocalDoc.new(), update)
      assert LocalDoc.Text.to_string(doc, @text) == "Hello"
    end

    test "an update is broadcast and survives a restart of the DocServer" do
      topic = "y_doc_room:restart"
      socket = join_room(topic)
      message = insert_message("Hello")
      push(socket, "yjs", {:binary, message})
      assert_broadcast "yjs", {:binary, ^message}

      old_pid = socket.assigns.doc_pid
      GenServer.stop(old_pid)
      assert_push "yjs_resync", %{}

      {new_pid, _} = :syn.lookup(:doc_servers, "restart")
      assert new_pid != old_pid
      assert LocalDoc.Text.to_string(:sys.get_state(new_pid).doc, @text) == "Hello"
    end

    test "awareness is broadcast, and removed when its channel goes away" do
      Process.flag(:trap_exit, true)
      topic = "y_doc_room:awareness"
      socket = join_room(topic)
      doc_pid = socket.assigns.doc_pid

      update =
        LocalAwareness.new(1)
        |> LocalAwareness.set_local_state(%{"name" => "alice"})
        |> LocalAwareness.encode_update()

      push(socket, "yjs", {:binary, LocalSync.encode!({:awareness, update})})
      assert_broadcast "yjs", {:binary, <<1, _::binary>>}

      assert LocalDocServer.awareness_states(:sys.get_state(doc_pid)) ==
               %{1 => %{"name" => "alice"}}

      close(socket)

      assert_broadcast "yjs", {:binary, <<1, _::binary>> = message}
      {:ok, {:awareness, update}} = LocalSync.decode(message)
      assert update =~ "null"
      assert LocalDocServer.awareness_states(:sys.get_state(doc_pid)) == %{}
    end
  end
end
