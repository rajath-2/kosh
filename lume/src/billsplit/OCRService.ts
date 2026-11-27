import TextRecognition from '@react-native-ml-kit/text-recognition';

// On-device ML Kit (Latin script). Returns the recognized text, lines joined by newline ('' if nothing found).
export async function recognizeText(imageUri: string): Promise<string> {
  const r = await TextRecognition.recognize(imageUri);
  return r.blocks.flatMap(b => b.lines.map(l => l.text)).join('\n');
}
