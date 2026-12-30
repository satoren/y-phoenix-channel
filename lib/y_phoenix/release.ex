defmodule YPhoenix.Release do
  @moduledoc """
  Runs the migrations of a release, where Mix is not available. See `rel/overlays/Procfile`.
  """
  @app :y_phoenix

  def migrate do
    Application.load(@app)

    for repo <- Application.fetch_env!(@app, :ecto_repos) do
      {:ok, _, _} = Ecto.Migrator.with_repo(repo, &Ecto.Migrator.run(&1, :up, all: true))
    end
  end
end
