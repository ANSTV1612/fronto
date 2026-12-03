import { useLocalSearchParams } from 'expo-router';
import { JoinForm } from '../../features/JoinForm';

/** Deep link fronto://join/CODE */
export default function JoinWithCode() {
  const { code } = useLocalSearchParams<{ code: string }>();
  return <JoinForm initialCode={String(code ?? '')} />;
}
