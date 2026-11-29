import { BookOpen, LogOut } from "lucide-react";
import { Link, Route, Routes, useLocation, useParams } from "react-router";
import { Page } from "@/components/Page";
import { ThemeSettings } from "@/components/ThemeSettings";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useSession } from "@/session";
import CoursePage from "@/pages/Course";
import CoursesPage from "@/pages/Courses";
import SignInPage from "@/pages/SignIn";

// Keyed by id so moving between courses starts from a clean loading state.
function CourseRoute() {
  const { id = "" } = useParams();
  return <CoursePage key={id} id={id} />;
}

function NotFound() {
  useDocumentTitle("Page not found");
  return (
    <Page>
      <p className="text-muted-foreground">Page not found.</p>
    </Page>
  );
}

// Canvas-style icon rail on the left; the content area owns the rest of the
// width. Below lg the rail collapses into a top bar so phones keep their height.
function Rail({ username, signOut }: { username: string | null; signOut: () => void }) {
  const { pathname } = useLocation();
  const onCourses = pathname === "/" || pathname.startsWith("/courses");

  return (
    <aside className="sticky top-0 hidden h-dvh shrink-0 flex-col items-center gap-1 border-r border-sidebar-border bg-sidebar px-2 py-4 text-sidebar-foreground lg:flex">
      <Link
        to="/"
        aria-label="Personal LMS home"
        className="mb-4 grid size-10 place-items-center rounded-xl bg-sidebar-primary text-sm font-semibold text-sidebar-primary-foreground"
      >
        PL
      </Link>

      {username && (
        <Link
          to="/"
          aria-current={onCourses ? "page" : undefined}
          className={cn(
            "flex w-full flex-col items-center gap-1 rounded-lg px-2 py-2 text-[0.7rem] font-medium",
            onCourses
              ? "bg-sidebar-primary text-sidebar-primary-foreground"
              : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
          )}
        >
          <BookOpen className="size-5" />
          Courses
        </Link>
      )}

      <div className="mt-auto flex w-full flex-col items-center gap-2 border-t border-sidebar-border pt-3">
        {username && (
          <span className="w-full truncate text-center text-[0.7rem] text-sidebar-foreground/70" title={username}>
            {username}
          </span>
        )}
        <div className="flex w-full flex-col items-center gap-1">
          <ThemeSettings className="size-12" />
          {username && (
            <Button
              variant="ghost"
              size="icon"
              onClick={signOut}
              aria-label="Sign out"
              title="Sign out"
              className="size-12 text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
            >
              <LogOut className="size-5" />
            </Button>
          )}
        </div>
      </div>
    </aside>
  );
}

export default function App() {
  const { username, signOut } = useSession();

  return (
    <div className="flex h-dvh overflow-hidden bg-background text-foreground">
      <Rail username={username} signOut={signOut} />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex shrink-0 items-center justify-between border-b border-sidebar-border bg-sidebar px-4 py-3 text-sidebar-foreground sm:px-6 lg:hidden">
          <Link to="/" className="font-semibold">
            Personal LMS
          </Link>
          <div className="flex items-center gap-3 text-sm">
            {username && <span className="text-sidebar-foreground/70">{username}</span>}
            <ThemeSettings side="bottom" />
            {username && (
              <Button
                variant="ghost"
                size="icon"
                onClick={signOut}
                aria-label="Sign out"
                title="Sign out"
                className="text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              >
                <LogOut className="size-5" />
              </Button>
            )}
          </div>
        </header>

        <main className="flex min-h-0 flex-1 flex-col">
          {username ? (
            <Routes>
              <Route path="/" element={<CoursesPage />} />
              <Route path="/courses/:id" element={<CourseRoute />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          ) : (
            // Signing in keeps the URL, so a course link opens right after.
            <SignInPage />
          )}
        </main>
      </div>
    </div>
  );
}
