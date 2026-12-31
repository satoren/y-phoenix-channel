defmodule YPhoenix.SentryEventFilter do
  @moduledoc """
  Drops the events that are only noise before they are sent to Sentry.

  On a deploy, stdout and stderr of the old instance can be closed before it logs
  that it shuts down. The default logger handler then crashes with `:epipe`, which
  Sentry reports as the exception of its writer process and as the termination of
  the handler itself.
  """

  alias Sentry.Event

  @doc """
  The `:before_send` callback of Sentry. Also gets the transactions, which it keeps.
  """
  def before_send(%Event{} = event) do
    if closed_stdout?(event), do: nil, else: event
  end

  def before_send(other), do: other

  defp closed_stdout?(%Event{exception: [_ | _] = exceptions}) do
    Enum.any?(exceptions, fn exception ->
      mentions?(exception.value, "epipe") and in_logger_handler?(exception.stacktrace)
    end)
  end

  defp closed_stdout?(%Event{message: %{formatted: message}}) do
    mentions?(message, ":epipe") and mentions?(message, ":logger_std_h")
  end

  defp closed_stdout?(_event), do: false

  defp in_logger_handler?(%{frames: [_ | _] = frames}) do
    Enum.any?(frames, &(&1.module == :logger_std_h))
  end

  defp in_logger_handler?(_stacktrace), do: false

  defp mentions?(text, part), do: is_binary(text) and String.contains?(text, part)
end
