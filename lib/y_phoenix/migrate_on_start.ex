defmodule YPhoenix.MigrateOnStart do
  @moduledoc """
  Runs the pending migrations in the background when the app starts.

  It does not hold up the start: during a deploy the previous instance may use both
  connections of the free database of Gigalixir, and it is only stopped once this one is
  healthy. So it tries again until it gets a connection.
  """
  use Task, restart: :transient
  require Logger

  @retry_ms 10_000

  def start_link(_opts), do: Task.start_link(__MODULE__, :run, [])

  def run do
    for repo <- Application.fetch_env!(:y_phoenix, :ecto_repos) do
      Ecto.Migrator.run(repo, :up, all: true)
    end

    :ok
  catch
    kind, reason ->
      Logger.warning("Migration failed, trying again: #{Exception.format(kind, reason)}")
      Process.sleep(@retry_ms)
      run()
  end
end
