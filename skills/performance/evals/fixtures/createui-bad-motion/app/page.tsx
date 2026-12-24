import { motion } from "motion/react"

export default function Page({ open }) {
  return (
    <main>
      <div className="transition-[max-height] duration-300" />
      <div className="hover:transition-all" />
      <motion.div animate={{ maxHeight: 200 }} />
      <motion.aside animate={{ width: open ? 240 : 0 }} />
    </main>
  )
}
