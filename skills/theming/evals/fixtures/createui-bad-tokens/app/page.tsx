export default function Page({ theme }) {
  return (
    <div className="bg-static dark:bg-weak text-body dark:hover:text-strongest">
      <span className={theme === "dark" ? "bg-strong" : "bg-weak"}>Plan</span>
    </div>
  )
}
