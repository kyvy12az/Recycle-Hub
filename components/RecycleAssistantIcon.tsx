import Svg, { Ellipse, Path, Rect } from 'react-native-svg';
import Colors from '@/constants/colors';

export function RecycleAssistantIcon({ size = 36 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40" accessible={false}>
      <Path
        fill="#A8EFA9"
        d="M19 15v-3C13 12 9 9 9 4c6-1 10 1 11 5 2-5 6-8 12-8 0 6-4 10-11 10v4z"
      />
      <Rect x={5} y={21} width={30} height={9} rx={4} fill={Colors.white} />
      <Rect x={8} y={14} width={24} height={22} rx={7} fill={Colors.white} />
      <Ellipse cx={15} cy={24} rx={2} ry={3.2} fill={Colors.primaryDark} />
      <Ellipse cx={25} cy={24} rx={2} ry={3.2} fill={Colors.primaryDark} />
      <Path
        d="M18 28q2 2 4 0"
        fill="none"
        stroke={Colors.primaryDark}
        strokeWidth={1.5}
        strokeLinecap="round"
      />
    </Svg>
  );
}
