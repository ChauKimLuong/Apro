'use client';

import { useSyncExternalStore, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { TbArrowLeft, TbArrowRight } from 'react-icons/tb';

// Adapted from the Animated Testimonials reference supplied by the user.
// Product examples replace portraits and testimonial claims; styles use the app's CSS.
type Example = {
  name: string;
  designation: string;
  quote: string;
  visual: ReactNode;
  details: ReactNode;
};

const reducedMotionQuery = '(prefers-reduced-motion: reduce)';
const readReducedMotion = () => window.matchMedia(reducedMotionQuery).matches;
const serverReducedMotion = () => false;

function subscribeToReducedMotion(callback: () => void) {
  const media = window.matchMedia(reducedMotionQuery);
  media.addEventListener('change', callback);
  return () => media.removeEventListener('change', callback);
}

export function AnimatedTestimonials({
  testimonials,
  active,
  onChange,
}: {
  testimonials: Example[];
  active: number;
  onChange: (index: number) => void;
}) {
  const reduced = useSyncExternalStore(subscribeToReducedMotion, readReducedMotion, serverReducedMotion);
  const select = (index: number) => onChange((index + testimonials.length) % testimonials.length);
  const current = testimonials[active];
  return (
    <div className="lp-animated-examples">
      <div className="lp-example-deck" aria-label="Biểu mẫu minh họa">
        {testimonials.map((item, index) => {
          const depth = (index - active + testimonials.length) % testimonials.length;
          return (
            <motion.div
              className="lp-example-card"
              key={item.name}
              initial={false}
              aria-hidden={index !== active}
              inert={index !== active}
              animate={{
                opacity: depth === 0 ? 1 : 0.65,
                scale: depth === 0 ? 1 : 0.95,
                rotate: depth === 0 ? 0 : depth === 1 ? -5 : 6,
                y: reduced ? 0 : depth === 0 ? [0, -36, 0] : depth * 8,
                zIndex: 10 - depth,
              }}
              transition={{ duration: reduced ? 0 : 0.4, ease: 'easeInOut' }}
            >
              {item.visual}
            </motion.div>
          );
        })}
      </div>
      <div
        className="lp-example-description"
        id="case-panel"
        role="tabpanel"
        aria-labelledby={'case-tab-' + active}
      >
        <motion.div
          key={active}
          initial={reduced ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduced ? 0 : 0.2, ease: 'easeInOut' }}
        >
          <span className="lp-example-category">{current.designation}</span>
          <h3>{current.name}</h3>
          <p className="lp-example-quote" aria-label={current.quote}>
            {current.quote.split(' ').map((word, index) => (
              <motion.span
                aria-hidden="true"
                key={index}
                initial={reduced ? false : { opacity: 0, filter: 'blur(8px)', y: 5 }}
                animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }}
                transition={{
                  duration: reduced ? 0 : 0.2,
                  delay: reduced ? 0 : index * 0.02,
                  ease: 'easeInOut',
                }}
              >
                {word}{' '}
              </motion.span>
            ))}
          </p>
          {current.details}
        </motion.div>
        <div className="lp-example-controls">
          <button type="button" aria-label="Ứng dụng trước" onClick={() => select(active - 1)}>
            <TbArrowLeft />
          </button>
          <button type="button" aria-label="Ứng dụng tiếp theo" onClick={() => select(active + 1)}>
            <TbArrowRight />
          </button>
          <div className="lp-example-tabs" role="tablist" aria-label="Tình huống sử dụng">
            {testimonials.map((item, index) => (
              <button
                role="tab"
                id={'case-tab-' + index}
                key={item.name}
                aria-label={item.name}
                aria-selected={active === index}
                aria-controls="case-panel"
                tabIndex={active === index ? 0 : -1}
                onClick={() => select(index)}
                onKeyDown={(event) => {
                  if (['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) {
                    event.preventDefault();
                    const next =
                      event.key === 'Home'
                        ? 0
                        : event.key === 'End'
                          ? testimonials.length - 1
                          : (index + (event.key === 'ArrowRight' ? 1 : testimonials.length - 1)) %
                            testimonials.length;
                    select(next);
                    document.getElementById('case-tab-' + next)?.focus();
                  }
                }}
              >
                <span />
              </button>
            ))}
          </div>
          <span className="lp-example-count" aria-live="polite">
            0{active + 1} / 0{testimonials.length}
          </span>
        </div>
      </div>
    </div>
  );
}
