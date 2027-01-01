defmodule YPhoenix.SentryEventFilterTest do
  use ExUnit.Case, async: true

  alias Sentry.Event
  alias YPhoenix.SentryEventFilter

  @epipe %ArgumentError{
    message:
      "errors were found at the given arguments:\n\n  * 1st argument: broken pipe (epipe)\n"
  }
  @logger_stacktrace [
    {:io, :put_chars, 2, [file: ~c"io.erl", line: 205]},
    {:logger_std_h, :write_to_dev, 2, [file: ~c"logger_std_h.erl", line: 684]},
    {:logger_std_h, :file_ctrl_loop, 1, [file: ~c"logger_std_h.erl", line: 605]}
  ]

  test "is the before_send callback of Sentry" do
    assert Application.fetch_env!(:sentry, :before_send) == {SentryEventFilter, :before_send}
  end

  test "drops the crash of the logger writer when stdout is closed" do
    event = Event.create_event(exception: @epipe, stacktrace: @logger_stacktrace)

    assert SentryEventFilter.before_send(event) == nil
  end

  test "drops the termination of the logger handler when stdout is closed" do
    event =
      Event.create_event(
        message: """
        GenServer #PID<0.2468.0> terminating
        ** (stop) {:error, {:write_failed, %{type: :standard_io}, {:badarg, [{:io, :put_chars, \
        [:standard_error, ~c"Failed to write log message to stdout, trying stderr\\n"], \
        [error_info: %{cause: {:device, :epipe}, module: :erl_stdlib_errors}]}]}}}
            (kernel 11.0.4) logger_std_h.erl:443: :logger_std_h.handle_info/3
        """
      )

    assert SentryEventFilter.before_send(event) == nil
  end

  test "keeps an epipe from elsewhere" do
    exception =
      Event.create_event(
        exception: @epipe,
        stacktrace: [{YPhoenix.Uploads, :create, 1, [file: ~c"uploads.ex", line: 1]}]
      )

    without_stacktrace = Event.create_event(exception: @epipe)
    message = Event.create_event(message: "GenServer terminating\n** (stop) {:error, :epipe}")

    for event <- [exception, without_stacktrace, message] do
      assert SentryEventFilter.before_send(event) == event
    end
  end

  test "keeps other errors of the logger handler" do
    exception =
      Event.create_event(
        exception: %ArgumentError{message: "no space left on device (enospc)"},
        stacktrace: @logger_stacktrace
      )

    message = Event.create_event(message: ":logger_std_h.handle_info/3 {:device, :enospc}")

    for event <- [exception, message] do
      assert SentryEventFilter.before_send(event) == event
    end
  end

  test "keeps transactions" do
    transaction = struct(Sentry.Transaction)

    assert SentryEventFilter.before_send(transaction) == transaction
  end
end
