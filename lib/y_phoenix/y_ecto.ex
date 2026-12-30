defmodule YPhoenix.YEcto do
  defmacro __using__(opts) do
    repo = opts[:repo]
    schema = opts[:schema]

    quote do
      import Ecto.Query
      require Logger
      alias Yex.LocalDoc

      @repo unquote(repo)
      @schema unquote(schema)

      @flush_size 400

      # Stored updates are read in parts of about this size, as the history of a document,
      # with the images that were deleted from it, can be far larger than the document.
      @load_bytes 1024 * 1024

      def get_y_doc(doc_name) do
        sizes = get_update_sizes(doc_name)

        # Not in one transaction: deleted content is only freed on commit, so the whole
        # history of the document would be on the heap at once.
        ydoc =
          sizes
          |> chunk_ids()
          |> Enum.reduce(LocalDoc.new(), fn ids, ydoc ->
            ids |> get_updates() |> Enum.reduce(ydoc, &apply_stored_update/2)
          end)

        flush_if_needed(doc_name, ydoc, sizes)

        ydoc
      end

      def insert_update(doc_name, value) do
        @repo.insert(%@schema{docName: doc_name, value: value, version: :v1})
      end

      def get_state_vector(doc_name) do
        query =
          from y in @schema,
            where: y.docName == ^doc_name and y.version == :v1_sv,
            select: y

        @repo.one(query)
      end

      def get_diff(doc_name, sv) do
        doc = get_y_doc(doc_name)
        LocalDoc.encode_state_as_update(doc, sv)
      end

      def clear_document(doc_name) do
        query =
          from y in @schema,
            where: y.docName == ^doc_name

        @repo.delete_all(query)
      end

      # An update that cannot be read is skipped, so that the rest can still be loaded.
      defp apply_stored_update(update, ydoc) do
        case LocalDoc.apply_update(ydoc, update.value) do
          {:ok, ydoc} ->
            ydoc

          {:error, reason} ->
            Logger.warning(
              "Skipped stored update #{update.id} of #{update.docName}: #{inspect(reason)}"
            )

            ydoc
        end
      end

      defp put_state_vector(doc_name, state_vector) do
        case get_state_vector(doc_name) do
          nil -> %@schema{docName: doc_name, version: :v1_sv}
          state_vector -> state_vector
        end
        |> @schema.changeset(%{value: state_vector})
        |> @repo.insert_or_update()
      end

      defp get_update_sizes(doc_name) do
        query =
          from y in @schema,
            where: y.docName == ^doc_name and y.version == :v1,
            select: {y.id, fragment("octet_length(?)", y.value)},
            order_by: [y.inserted_at, y.id]

        @repo.all(query)
      end

      defp get_updates(ids) do
        query =
          from y in @schema,
            where: y.id in ^ids,
            order_by: [y.inserted_at, y.id]

        @repo.all(query)
      end

      defp chunk_ids(sizes) do
        Enum.chunk_while(
          sizes,
          {[], 0},
          fn {id, size}, {ids, total} ->
            if ids != [] and total + size > @load_bytes do
              {:cont, Enum.reverse(ids), {[id], size}}
            else
              {:cont, {[id | ids], total + size}}
            end
          end,
          fn
            {[], _} -> {:cont, nil}
            {ids, _} -> {:cont, Enum.reverse(ids), nil}
          end
        )
      end

      # Replaces the updates by one when there are many, or when most of what they hold is
      # no longer in the document.
      defp flush_if_needed(doc_name, ydoc, sizes) do
        stored_bytes = sizes |> Enum.map(&elem(&1, 1)) |> Enum.sum()

        if length(sizes) > @flush_size or stored_bytes > @load_bytes do
          {:ok, update} = LocalDoc.encode_state_as_update(ydoc)

          if length(sizes) > @flush_size or stored_bytes > 2 * byte_size(update) do
            sv = LocalDoc.encode_state_vector(ydoc)
            flush_document(doc_name, update, sv, Enum.map(sizes, &elem(&1, 0)))
          end
        end
      end

      # Deletes just the updates that were read: others may have been stored since.
      defp flush_document(doc_name, update, sv, ids) do
        {:ok, _} =
          @repo.transaction(fn ->
            @repo.insert!(%@schema{docName: doc_name, value: update, version: :v1})
            {:ok, _} = put_state_vector(doc_name, sv)
            @repo.delete_all(from y in @schema, where: y.id in ^ids)
          end)
      end
    end
  end
end
