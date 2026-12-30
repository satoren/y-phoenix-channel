defmodule YPhoenixWeb.UploadControllerTest do
  use YPhoenixWeb.ConnCase

  import Ecto.Query

  alias YPhoenix.MyYEcto
  alias YPhoenix.Repo
  alias YPhoenix.Upload
  alias YPhoenix.Uploads

  @png <<137, "PNG", 13, 10, 26, 10, 0, 255>>

  defp upload(conn, data, content_type \\ "image/png") do
    conn |> put_req_header("content-type", content_type) |> post(~p"/uploads", data)
  end

  defp limit(limits) do
    config = Application.fetch_env!(:y_phoenix, Uploads)
    on_exit(fn -> Application.put_env(:y_phoenix, Uploads, config) end)
    Application.put_env(:y_phoenix, Uploads, Keyword.merge(config, limits))
  end

  defp make_old do
    two_days_ago = DateTime.add(DateTime.utc_now(:second), -2, :day)
    Repo.update_all(Upload, set: [updated_at: two_days_ago])
  end

  test "serves what was uploaded", %{conn: conn} do
    %{"url" => url} = conn |> upload(@png) |> json_response(201)
    shown = get(conn, url)

    assert response(shown, 200) == @png
    assert get_resp_header(shown, "content-type") == ["image/png"]
    assert get_resp_header(shown, "x-content-type-options") == ["nosniff"]
    assert [csp] = get_resp_header(shown, "content-security-policy")
    assert csp =~ "sandbox"
    assert [cache] = get_resp_header(shown, "cache-control")
    assert cache =~ "immutable"

    [etag] = get_resp_header(shown, "etag")
    assert conn |> put_req_header("if-none-match", etag) |> get(url) |> response(304) == ""
  end

  test "stores the same image once", %{conn: conn} do
    first = conn |> upload(@png) |> json_response(201)
    assert conn |> upload(@png) |> json_response(201) == first
    assert Repo.aggregate(Upload, :count) == 1
  end

  test "refuses what is not an image, is empty or is too large", %{conn: conn} do
    limit(max_bytes: 10)

    assert conn |> upload("<script>", "text/html") |> json_response(415)
    assert conn |> upload("") |> json_response(400)
    assert conn |> upload(String.duplicate("a", 10)) |> json_response(201)
    assert conn |> upload(String.duplicate("a", 11)) |> json_response(413)
  end

  test "returns 404 for an unknown image", %{conn: conn} do
    assert conn |> get(~p"/uploads/unknown") |> json_response(404)
  end

  test "makes room by deleting old images that no document uses", %{conn: conn} do
    limit(max_count: 2)
    %{"url" => used} = conn |> upload("used") |> json_response(201)
    %{"url" => unused} = conn |> upload("unused") |> json_response(201)

    doc = Yex.Doc.new()
    Yex.Map.set(Yex.Doc.get_map(doc, "map"), "image", %{"url" => used})
    {:ok, _} = MyYEcto.insert_update("images", Yex.encode_state_as_update!(doc))

    # Both are too recent to be deleted
    assert conn |> upload("new") |> json_response(507)

    make_old()
    assert conn |> upload("new") |> json_response(201)
    assert conn |> get(used) |> response(200) == "used"
    assert conn |> get(unused) |> json_response(404)
  end

  test "limits the total size", %{conn: conn} do
    limit(max_total_bytes: 10)
    assert conn |> upload("12345678") |> json_response(201)
    assert conn |> upload("abc") |> json_response(507)
    assert Repo.one(from u in Upload, select: sum(u.size)) == 8
  end
end
