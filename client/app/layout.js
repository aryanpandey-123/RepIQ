import "./globals.css";

export const metadata = {
  title: "RepIQ Workout Tracker",
  description: "Track workouts, body measurements, progress photos, and PRs.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
