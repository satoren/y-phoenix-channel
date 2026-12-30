defmodule YPhoenixWeb.Layouts do
  @moduledoc """
  This module holds different layouts used by your application.

  See the `layouts` directory for all templates available.
  The "root" layout is a skeleton rendered as part of the
  application router. The "app" layout is set as the default
  layout on both `use YPhoenixWeb, :controller` and
  `use YPhoenixWeb, :live_view`.
  """
  use YPhoenixWeb, :html

  embed_templates "layouts/*"

  @doc """
  Returns the JSON configuration of the browser's Sentry SDK, read by
  `assets/js/sentry.ts`, or `nil` when no frontend DSN is configured.
  """
  def sentry_config do
    config = Application.get_env(:y_phoenix, :sentry_frontend, [])

    if config[:dsn] do
      Jason.encode!(%{
        dsn: config[:dsn],
        environment: Application.get_env(:sentry, :environment_name),
        release: Application.get_env(:sentry, :release),
        tracesSampleRate: config[:traces_sample_rate]
      })
    end
  end
end
