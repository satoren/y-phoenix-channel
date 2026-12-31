# This file is responsible for configuring your application
# and its dependencies with the aid of the Config module.
#
# This configuration file is loaded before any dependency and
# is restricted to this project.

# General application configuration
import Config

config :y_phoenix,
  ecto_repos: [YPhoenix.Repo],
  generators: [timestamp_type: :utc_datetime]

# Configures the endpoint
config :y_phoenix, YPhoenixWeb.Endpoint,
  url: [host: "localhost"],
  adapter: Bandit.PhoenixAdapter,
  render_errors: [
    formats: [html: YPhoenixWeb.ErrorHTML, json: YPhoenixWeb.ErrorJSON],
    layout: false
  ],
  pubsub_server: YPhoenix.PubSub,
  live_view: [signing_salt: "b418s+18"]

# Limits of the uploaded images, see `YPhoenix.Uploads`
#
# The free database of Gigalixir has 10,000 rows, of which each image takes one.
config :y_phoenix, YPhoenix.Uploads,
  max_bytes: 2 * 1024 * 1024,
  max_total_bytes: 100 * 1024 * 1024,
  max_count: 1_000

# Configures the mailer
#
# By default it uses the "Local" adapter which stores the emails
# locally. You can see the emails in your browser, at "/dev/mailbox".
#
# For production it's recommended to configure a different adapter
# at the `config/runtime.exs`.
config :y_phoenix, YPhoenix.Mailer, adapter: Swoosh.Adapters.Local

# Configure tailwind (the version is required)
config :tailwind,
  version: "3.4.3",
  y_phoenix: [
    args: ~w(
      --config=tailwind.config.js
      --input=css/app.css
      --output=../priv/static/assets/app.css
    ),
    cd: Path.expand("../assets", __DIR__)
  ]

# Configures Elixir's Logger
config :logger, :console,
  format: "$time $metadata[$level] $message\n",
  metadata: [:request_id]

# Use Jason for JSON parsing in Phoenix
config :phoenix, :json_library, Jason

# Configures Sentry
#
# Nothing is sent unless a DSN is set, see `config/runtime.exs`.
config :sentry,
  environment_name: config_env(),
  # Gigalixir sets SOURCE_VERSION to the current commit SHA
  release: System.get_env("SOURCE_VERSION"),
  in_app_otp_apps: [:y_phoenix],
  enable_source_code_context: true,
  root_source_code_paths: [File.cwd!()],
  before_send: {YPhoenix.SentryEventFilter, :before_send},
  logs: [level: :info, metadata: [:request_id]]

# Sends OpenTelemetry spans to Sentry
config :opentelemetry,
  span_processor: {Sentry.OpenTelemetry.SpanProcessor, []},
  sampler: {Sentry.OpenTelemetry.Sampler, []},
  # Keep :trace_context before Sentry.OpenTelemetry.Propagator
  text_map_propagators: [:trace_context, :baggage, Sentry.OpenTelemetry.Propagator]

# Import environment specific config. This must remain at the bottom
# of this file so it overrides the configuration defined above.
import_config "#{config_env()}.exs"
