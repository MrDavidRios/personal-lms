import { BookOpen, LogOut } from "lucide-react";
import { Link, Route, Routes, useLocation, useParams } from "react-router";
import { Page } from "@/components/Page";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { useSession } from "@/session";
import CoursePage from "@/pages/Course";
import CoursesPage from "@/pages/Courses";
import SignInPage from "@/pages/SignIn";

// Keyed by id so moving between courses starts from a clean loading state.
function CourseRoute() {
  const { id = "" } = useParams();
  return <CoursePage key={id} id={id} />;
}

// Canvas-style icon rail on the left; the content area owns the rest of the
// width. Below lg the rail collapses into a top bar so phones keep their height.
function Rail({ username, signOut }: { username: string | null; signOut: () => void }) {
  const { pathname } = useLocation();
  const onCourses = pathname === "/" || pathname.startsWith("/courses");

  return (
    <aside className="sticky top-0 hidden h-dvh shrink-0 flex-col items-center gap-1 border-r px-2 py-4 lg:flex">
      <Link
        to="/"
        aria-label="Personal LMS home"
        className="mb-4 grid size-10 place-items-center rounded-xl bg-primary text-sm font-semibold text-primary-foreground"
      >
        PL
      </Link>

      {username && (
        <Link
          to="/"
          aria-current={onCourses ? "page" : undefined}
          className={cn(
            "flex w-full flex-col items-center gap-1 rounded-lg px-2 py-2 text-[0.7rem] font-medium",
            onCourses ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          <BookOpen className="size-5" />
          Courses
        </Link>
      )}

      <div className="mt-auto flex w-full flex-col items-center gap-2 border-t pt-3">
        {username && (
          <>
            <span className="w-full truncate text-center text-[0.7rem] text-muted-foreground" title={username}>
              {username}
            </span>
            <Button
              variant="ghost"
              onClick={signOut}
              className="h-auto w-full flex-col gap-1 py-2 text-[0.7rem]"
            >
              <LogOut />
              Sign out
            </Button>
          </>
        )}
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
        <header className="flex shrink-0 items-center justify-between border-b px-4 py-3 sm:px-6 lg:hidden">
          <Link to="/" className="font-semibold">
            Personal LMS
          </Link>
          {username && (
            <div className="flex items-center gap-3 text-sm">
              <span className="text-muted-foreground">{username}</span>
              <Button variant="outline" size="sm" onClick={signOut}>
                Sign out
              </Button>
            </div>
          )}
        </header>

        <main className="flex min-h-0 flex-1 flex-col">
          {username ? (
            <Routes>
              <Route path="/" element={<CoursesPage />} />
              <Route path="/courses/:id" element={<CourseRoute />} />
              <Route
                path="*"
                element={
                  <Page>
                    <p className="text-muted-foreground">Page not found.</p>
                  </Page>
                }
              />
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
