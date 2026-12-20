'use client';

import { motion, useReducedMotion } from 'framer-motion';
import type { ReactNode } from 'react';

type RevealProps = {
  children: ReactNode;
  className?: string;
  /** Delay in seconds before the reveal starts. */
  delay?: number;
  /** Direction the element animates in from. */
  from?: 'up' | 'down' | 'left' | 'right' | 'none';
  as?: 'div' | 'li' | 'section' | 'article' | 'span';
};

const OFFSET = 24;

export function Reveal({ children, className, delay = 0, from = 'up', as = 'div' }: RevealProps) {
  const reduceMotion = useReducedMotion();

  const offset = {
    up: { y: OFFSET },
    down: { y: -OFFSET },
    left: { x: OFFSET },
    right: { x: -OFFSET },
    none: {},
  }[from];

  const MotionTag = motion[as];

  return (
    <MotionTag
      className={className}
      initial={false}
      whileInView={
        reduceMotion
          ? undefined
          : {
              opacity: [0.75, 1],
              x: [offset.x ?? 0, 0],
              y: [offset.y ?? 0, 0],
            }
      }
      viewport={{ once: true, margin: '-80px' }}
      transition={{ duration: 0.55, delay, ease: [0.21, 0.47, 0.32, 0.98] }}
    >
      {children}
    </MotionTag>
  );
}

/** Staggered container - pair with <StaggerItem>. */
export function Stagger({
  children,
  className,
  delayChildren = 0,
}: {
  children: ReactNode;
  className?: string;
  delayChildren?: number;
}) {
  return (
    <motion.div
      className={className}
      initial={false}
      whileInView="show"
      viewport={{ once: true, margin: '-60px' }}
      variants={{
        show: {
          transition: { staggerChildren: 0.08, delayChildren },
        },
      }}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({ children, className }: { children: ReactNode; className?: string }) {
  const reduceMotion = useReducedMotion();
  return (
    <motion.div
      className={className}
      variants={{
        show: reduceMotion
          ? {}
          : { opacity: [0.75, 1], y: [12, 0], transition: { duration: 0.5, ease: 'easeOut' } },
      }}
    >
      {children}
    </motion.div>
  );
}
