import { APPOINTMENTS_ENABLED } from "./lib/config/feature-visibility";
import { NextResponse, type NextRequest } from "next/server";

/** Impide servir el laboratorio antes de iniciar el stream del layout. */
export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  // Runtime veto: an image built with the menu enabled can still retire
  // appointment routes without rebuilding. A runtime flag cannot enable a
  // module whose build-time flag is off.
  const appointmentsAvailable =
    APPOINTMENTS_ENABLED && process.env.APPOINTMENTS_RUNTIME_ENABLED !== "false";
  if (
    !appointmentsAvailable &&
    (path === "/appointments" ||
      path.startsWith("/appointments/") ||
      path === "/patients/appointments")
  ) {
    const destination = new URL("/dashboard", request.url);
    return NextResponse.redirect(destination);
  }
  if (path !== "/nutrition/cycles-preview") return NextResponse.next();
  const host = request.headers.get("host")?.split(":")[0];
  if (
    process.env.NODE_ENV !== "development" ||
    (host !== "localhost" && host !== "127.0.0.1")
  ) {
    return new NextResponse(null, { status: 404 });
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/nutrition/cycles-preview",
    "/appointments/:path*",
    "/patients/appointments",
  ],
};
