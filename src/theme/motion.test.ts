import { Spring } from '@/theme/motion.tokens';

jest.mock('react-native-reanimated', () => ({ Easing: { bezier: () => 0, linear: 0 } }));

describe('Federn', () => {
  it.each(Object.entries(Spring))('%s schwingt nicht über ihr Ziel hinaus', (_name, { tension, friction }) => {
    // Dämpfungsgrad 1 bei Masse 1: friction = 2·√tension.
    expect(friction).toBeGreaterThanOrEqual(2 * Math.sqrt(tension));
  });
});
