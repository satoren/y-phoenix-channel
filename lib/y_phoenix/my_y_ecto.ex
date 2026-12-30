defmodule YPhoenix.MyYEcto do
  use YPhoenix.YEcto, repo: YPhoenix.Repo, schema: YPhoenix.YjsWritings
end

defmodule YPhoenix.EctoPersistence do
  @behaviour Yex.LocalSharedDoc.Persistence
  alias Yex.LocalDoc

  @impl true
  def bind(state, doc_name, doc) do
    ecto_doc = YPhoenix.MyYEcto.get_y_doc(doc_name)

    {:ok, new_updates} = LocalDoc.encode_state_as_update(doc)
    YPhoenix.MyYEcto.insert_update(doc_name, new_updates)

    {:ok, doc} = LocalDoc.apply_update(doc, LocalDoc.encode_state_as_update!(ecto_doc))
    {doc, state}
  end

  @impl true
  def unbind(_state, _doc_name, _doc) do
  end

  @impl true
  def update_v1(state, update, doc_name, _doc) do
    YPhoenix.MyYEcto.insert_update(doc_name, update)
    state
  end
end
