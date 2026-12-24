import { ThemeProvider } from "next-themes"

export default function Layout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
          <div className="light bg-away-solid p-4">
            <p className="text-strongest">Trial ends soon.</p>
          </div>
          <div className="bg-weak text-body dark:shadow-none">{children}</div>
        </ThemeProvider>
      </body>
    </html>
  )
}
