import { motion } from 'motion/react'

export function Toast() {
  return (
    <motion.div initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: 'easeIn' }}>
      <motion.div animate={{ height: 120 }} />
      <motion.span animate={{ rotate: 360 }} transition={{ duration: 2, repeat: Infinity }} />
    </motion.div>
  )
}

export const Press = () => <button className="transition-transform active:scale-(--motion-press-scale)">Press</button>
