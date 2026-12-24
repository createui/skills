import { ThemeProvider } from "next-themes"

export default function Layout({ children }) {
  return (
    <html lang="en">
      <body>
        <ThemeProvider attribute="class" enableColorScheme={false}>
          <div className="light p-4">{children}</div>
        </ThemeProvider>
      </body>
    </html>
  )
}
