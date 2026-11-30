import { useEffect } from "react";

const APP_NAME = "Personal LMS";

/** Keeps the browser tab in sync with the active page, e.g. "Courses - Personal LMS". */
export function useDocumentTitle(title?: string | null) {
  useEffect(() => {
    const page = title?.trim();
    document.title = page ? `${page} - ${APP_NAME}` : APP_NAME;
  }, [title]);
}
