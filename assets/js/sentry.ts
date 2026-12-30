// Import this file before anything else in every entry point, so that errors
// thrown while the rest of the page loads are captured too.
import * as Sentry from "@sentry/browser";
import type { RootOptions } from "react-dom/client";

// Rendered by the server, see YPhoenixWeb.Layouts.sentry_config/0.
const config = document.querySelector<HTMLMetaElement>(
  'meta[name="sentry-config"]',
)?.content;

if (config) {
  Sentry.init({
    ...JSON.parse(config),
    integrations: [
      Sentry.browserTracingIntegration(),
      Sentry.consoleLoggingIntegration({ levels: ["warn", "error"] }),
    ],
    // The pages are public, so don't collect data about their visitors.
    dataCollection: { userInfo: false },
  });
}

// React rethrows uncaught errors globally, where Sentry sees them. Errors caught
// by an error boundary are only logged, so report those explicitly.
export const reactRootOptions: RootOptions = {
  onCaughtError: (error, { componentStack }) => {
    console.error(error);
    Sentry.captureException(error, { contexts: { react: { componentStack } } });
  },
};
