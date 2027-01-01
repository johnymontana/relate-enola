// The packaged graphs. scripts/build-graphs.sh makes them from these commits.
export const GRAPHS = [
  { id: "yellowstone-golf", title: "Yellowstone Golf", about: "TypeScript game" },
  { id: "fastapi-template", title: "FastAPI full-stack template", about: "Python backend and React frontend",
    firstRoute: "/api/v1/password-recovery/{email}",
    routeNote: "Check these: Enola 0.5.11 reads this generated client's POST, PATCH and DELETE calls as GET, so a call listed here may use another method." },
  { id: "caddy", title: "Caddy", about: "Go web server" },
  { id: "freestyle-biathlon", title: "Freestyle Biathlon", about: "JavaScript game" },
  { id: "hono", title: "Hono", about: "TypeScript web framework" },
];
