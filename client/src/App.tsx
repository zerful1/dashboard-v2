import { useEffect, type CSSProperties } from "react";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { RouterProvider } from "react-router-dom";
import { Toaster } from "sonner";
import { AuthProvider } from "@/auth/AuthProvider";
import { Announcer } from "@/components/ui/Announcer";
import { router } from "@/router";
import { keepFocus } from "@/lib/keepFocus";
import { MAX_AGE, persister, savesWhatIsSaved } from "@/lib/persister";
import { shouldPersistQuery } from "@/lib/persistFilter";
import { createQueryClient } from "@/lib/queryClient";

// Error presentation and query defaults live in lib/queryClient.ts.
const queryClient = createQueryClient();
const saver = savesWhatIsSaved(persister, queryClient);

export function App() {
  useEffect(keepFocus, []);
  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister: saver,
        maxAge: MAX_AGE,
        // Bump on ANY change to a cached query's shape, or the restored cache reaches components expecting the new one.
        buster: "v10",
        dehydrateOptions: { shouldDehydrateQuery: shouldPersistQuery },
      }}
      // The copy on disk can miss the last second before the app closed, so it is shown at once but always asked for again.
      onSuccess={() => queryClient.invalidateQueries()}
    >
      <AuthProvider>
        <RouterProvider router={router} />
        <Announcer />
        <Toaster
          theme="dark"
          position="top-center"
          // sonner reads these variables; richColors would flood the whole toast with the signal colour.
          style={
            {
              "--normal-bg": "var(--color-bg)",
              "--normal-border": "var(--color-muted)",
              "--normal-text": "var(--color-text)",
              "--border-radius": "0px",
              fontFamily: "var(--font-sans)",
            } as CSSProperties
          }
          icons={{
            success: <ToastDot className="bg-good">✓</ToastDot>,
            error: <ToastDot className="bg-negative">!</ToastDot>,
          }}
        />
      </AuthProvider>
    </PersistQueryClientProvider>
  );
}

function ToastDot({ className, children }: { className: string; children: string }) {
  return (
    <span
      aria-hidden
      className={`flex h-4 w-4 items-center justify-center rounded-full text-[0.625rem] font-bold text-bg ${className}`}
    >
      {children}
    </span>
  );
}
