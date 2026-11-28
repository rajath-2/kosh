import TextRecognition from '@react-native-ml-kit/text-recognition';
import { layoutRows } from './BillSplitService';

// On-device ML Kit (Latin script). Returns the receipt as printed rows joined by newline ('' if nothing found).
export async function recognizeText(imageUri: string): Promise<string> {
  const r = await TextRecognition.recognize(imageUri);
  return layoutRows(r.blocks.flatMap(b => b.lines)).join('\n');
}
