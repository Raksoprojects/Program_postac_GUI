import { PDFDocument } from "pdf-lib";

/** Tekst pola formularza zapisanej karty PDF (do testow). */
export async function readFieldForTest(bytes: Uint8Array, name: string): Promise<string> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  return doc.getForm().getTextField(name).getText() ?? "";
}
