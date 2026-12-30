defmodule YPhoenixWeb.UploadController do
  use YPhoenixWeb, :controller

  alias YPhoenix.Uploads

  # The body is the image itself. A page of another site cannot send one, as an image
  # content type needs a CORS preflight.
  def create(conn, _params) do
    with {:ok, content_type} <- content_type(conn),
         {:ok, data, conn} <- read_image(conn),
         {:ok, id} <- Uploads.store(content_type, data) do
      conn |> put_status(:created) |> json(%{url: ~p"/uploads/#{id}"})
    else
      {:error, reason} -> conn |> put_status(status(reason)) |> json(%{error: reason})
    end
  end

  def show(conn, %{"id" => id}) do
    etag = ~s("#{id}")

    # The id is the hash of the data, so what the browser has is never outdated
    if etag in get_req_header(conn, "if-none-match") do
      conn |> cache(etag) |> send_resp(:not_modified, "")
    else
      case Uploads.get(id) do
        nil ->
          conn |> put_status(:not_found) |> json(%{error: :not_found})

        upload ->
          conn
          |> cache(etag)
          |> put_resp_header("x-content-type-options", "nosniff")
          # An SVG that is opened directly must not run scripts on this origin
          |> put_resp_header(
            "content-security-policy",
            "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox"
          )
          |> put_resp_content_type(upload.content_type, nil)
          |> send_resp(:ok, upload.data)
      end
    end
  end

  defp cache(conn, etag) do
    conn
    |> put_resp_header("cache-control", "public, max-age=31536000, immutable")
    |> put_resp_header("etag", etag)
  end

  # Checked before the body is read
  defp content_type(conn) do
    with [header] <- get_req_header(conn, "content-type"),
         {:ok, type, subtype, _params} <- Plug.Conn.Utils.media_type(header),
         content_type = "#{type}/#{subtype}",
         true <- content_type in Uploads.content_types() do
      {:ok, content_type}
    else
      _ -> {:error, :unsupported_type}
    end
  end

  defp read_image(conn) do
    case read_body(conn, length: Uploads.max_bytes()) do
      {:ok, data, conn} -> {:ok, data, conn}
      {:more, _data, _conn} -> {:error, :too_large}
      {:error, _reason} -> {:error, :unreadable}
    end
  end

  defp status(:unsupported_type), do: :unsupported_media_type
  defp status(:too_large), do: :request_entity_too_large
  defp status(:full), do: :insufficient_storage
  defp status(_reason), do: :bad_request
end
