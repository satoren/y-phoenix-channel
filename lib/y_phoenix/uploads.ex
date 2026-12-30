defmodule YPhoenix.Uploads do
  @moduledoc """
  Stores the images of the documents, which only hold their URL.

  They are kept in the database because the disk of a Gigalixir container is lost on every
  deploy. The limits keep them within the free database, which has 10,000 rows for
  everything and shares its disk with others. See `config/config.exs`.
  """
  import Ecto.Query

  alias YPhoenix.Repo
  alias YPhoenix.Upload
  alias YPhoenix.YjsWritings

  @content_types ~w(image/png image/jpeg image/gif image/webp image/avif image/svg+xml)

  # An upload may not be in a stored document yet, or be brought back by an undo.
  @unused_after_seconds 24 * 60 * 60

  def content_types, do: @content_types
  def max_bytes, do: config(:max_bytes)

  @doc """
  Stores an image and returns its id.

  When there is no room, the images that no document refers to are deleted first.
  """
  def store(content_type, data) do
    id = :sha256 |> :crypto.hash(data) |> Base.encode16(case: :lower)
    size = byte_size(data)

    cond do
      content_type not in @content_types -> {:error, :unsupported_type}
      size == 0 -> {:error, :empty}
      size > max_bytes() -> {:error, :too_large}
      touch(id) -> {:ok, id}
      has_room?(size) -> insert(id, content_type, size, data)
      delete_unused() > 0 and has_room?(size) -> insert(id, content_type, size, data)
      true -> {:error, :full}
    end
  end

  def get(id), do: Repo.get(Upload, id)

  @doc "Deletes the images that no stored document refers to, and returns how many."
  def delete_unused do
    used = used_ids()
    before = DateTime.add(DateTime.utc_now(:second), -@unused_after_seconds)

    {count, _} =
      Repo.delete_all(from u in Upload, where: u.updated_at < ^before and u.id not in ^used)

    count
  end

  # Strings are stored as they are in a Yjs update, so the URLs can be found without
  # loading the documents.
  defp used_ids do
    query =
      from w in YjsWritings,
        select:
          fragment(
            "(regexp_matches(encode(?, 'escape'), '/uploads/([0-9a-f]{64})', 'g'))[1]",
            w.value
          )

    query |> Repo.all() |> Enum.uniq()
  end

  defp touch(id) do
    {count, _} =
      Repo.update_all(from(u in Upload, where: u.id == ^id),
        set: [updated_at: DateTime.utc_now(:second)]
      )

    count > 0
  end

  defp has_room?(size) do
    {count, total} = Repo.one(from u in Upload, select: {count(), coalesce(sum(u.size), 0)})
    count < config(:max_count) and total + size <= config(:max_total_bytes)
  end

  defp insert(id, content_type, size, data) do
    upload = %Upload{id: id, content_type: content_type, size: size, data: data}
    # Not logged, as the log would hold the data
    Repo.insert!(upload, on_conflict: :nothing, log: false)
    {:ok, id}
  end

  defp config(key), do: :y_phoenix |> Application.fetch_env!(__MODULE__) |> Keyword.fetch!(key)
end
