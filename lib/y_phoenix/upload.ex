defmodule YPhoenix.Upload do
  use Ecto.Schema

  # The id is the SHA-256 of the data, so the same image is only stored once.
  @primary_key {:id, :string, autogenerate: false}
  schema "uploads" do
    field :content_type, :string
    field :size, :integer
    field :data, :binary, redact: true

    timestamps(type: :utc_datetime)
  end
end
