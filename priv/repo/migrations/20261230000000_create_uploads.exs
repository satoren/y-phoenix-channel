defmodule YPhoenix.Repo.Migrations.CreateUploads do
  use Ecto.Migration

  def change do
    create table("uploads", primary_key: false) do
      add :id, :string, primary_key: true
      add :content_type, :string, null: false
      add :size, :integer, null: false
      add :data, :binary, null: false

      timestamps(type: :utc_datetime)
    end
  end
end
