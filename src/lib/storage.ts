/**
 * Trwalosc i operacje na plikach dla wersji webowej.
 *
 * - Autozapis biezacej postaci + historii w localStorage (przetrwanie odswiezenia).
 * - Pobieranie plikow (JSON / PDF) przez link Blob (dziala na telefonie i desktopie).
 * - Wybor pliku przez ukryty <input type=file> (bez zaleznosci od File System Access API,
 *   ktore nie jest dostepne na iOS/Firefox).
 */

const AUTOSAVE_KEY = "wfrp4e:autosave";
const SETTINGS_KEY = "wfrp4e:settings";

export interface AutosaveSnapshot {
  character: unknown;
  history: unknown;
  overrideSkills: string[];
  overrideTalents: string[];
  /** Pozycje profesji recznie wylaczone z rozwoju. */
  excludedSkills?: string[];
  excludedTalents?: string[];
  /** PD wydane na niezatwierdzone zmiany w chwili zapisu. */
  pendingSpent?: number;
}

/** Globalne ustawienia aplikacji (niezalezne od postaci). */
export interface AppSettings {
  ruleset?: string;
  sourceFilter?: string;
  /** Pokazywac "profesje zla" (Chaos) przy wyborze profesji. */
  showEvil?: boolean;
  /** Pokazywac opcjonalna tresc z "Nacji Ludzkości". */
  showNations?: boolean;
  /** Tryb MG (modyfikatory, generator przedmiotow magicznych). */
  gmMode?: boolean;
}

/** Odczytuje globalne ustawienia (wariant zasad, filtr zrodel). */
export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as AppSettings;
  } catch {
    return {};
  }
}

/** Zapisuje globalne ustawienia (best-effort, scala z istniejacymi). */
export function saveSettings(patch: AppSettings): void {
  try {
    const current = loadSettings();
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...current, ...patch }));
  } catch (e) {
    console.warn("Zapis ustawien nieudany:", e);
  }
}

/** Zapisuje migawke stanu do localStorage (best-effort). */
export function saveAutosave(snapshot: AutosaveSnapshot): void {
  try {
    localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(snapshot));
  } catch (e) {
    console.warn("Autozapis nieudany:", e);
  }
}

/** Odczytuje migawke stanu z localStorage (lub null). */
export function loadAutosave(): AutosaveSnapshot | null {
  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AutosaveSnapshot;
  } catch (e) {
    console.warn("Odczyt autozapisu nieudany:", e);
    return null;
  }
}

/** Usuwa autozapis. */
export function clearAutosave(): void {
  try {
    localStorage.removeItem(AUTOSAVE_KEY);
  } catch {
    /* ignore */
  }
}

/** Tworzy bezpieczna nazwe pliku z nazwy postaci. */
export function safeFileName(name: string, extension: string): string {
  const base = (name || "postac")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^0-9a-zA-Z_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
  return `${base || "postac"}.${extension}`;
}

/** Pobiera dane jako plik (Blob) o podanej nazwie. */
export function downloadBlob(
  filename: string,
  data: string | Uint8Array,
  mime: string
): void {
  const blob = new Blob([data as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Uchwyt pliku z File System Access API (Chrome/Edge); w innych przegladarkach brak. */
export interface FileHandleLike {
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<{ write(data: BlobPart): Promise<void>; close(): Promise<void> }>;
  queryPermission?(o: { mode: "readwrite" }): Promise<PermissionState>;
  requestPermission?(o: { mode: "readwrite" }): Promise<PermissionState>;
}

type PickerWindow = Window & {
  showOpenFilePicker?: (o: unknown) => Promise<FileHandleLike[]>;
  showSaveFilePicker?: (o: unknown) => Promise<FileHandleLike>;
};

const pdfPickerTypes = [{ description: "Karta postaci PDF", accept: { "application/pdf": [".pdf"] } }];

/**
 * Wybor pliku PDF z zapamietaniem uchwytu (zapis z powrotem do tego samego pliku).
 * Bez File System Access API - zwykly dialog, handle = null.
 */
export async function pickPdfWithHandle(): Promise<{ file: File; handle: FileHandleLike | null } | null> {
  const w = window as PickerWindow;
  if (w.showOpenFilePicker) {
    try {
      const [handle] = await w.showOpenFilePicker({ types: pdfPickerTypes, multiple: false });
      return handle ? { file: await handle.getFile(), handle } : null;
    } catch (e) {
      if ((e as Error)?.name === "AbortError") return null;
      // Inny blad (np. kontekst bez uprawnien) - zwykly dialog ponizej.
    }
  }
  const file = await pickFile(".pdf,application/pdf");
  return file ? { file, handle: null } : null;
}

/** Zapisuje dane do pliku z uchwytu (pyta o zgode na zapis). Zwraca false przy odmowie/bledzie. */
export async function writeToHandle(handle: FileHandleLike, data: Uint8Array): Promise<boolean> {
  try {
    const opts = { mode: "readwrite" as const };
    if (handle.queryPermission && (await handle.queryPermission(opts)) !== "granted") {
      if (!handle.requestPermission || (await handle.requestPermission(opts)) !== "granted") return false;
    }
    const writable = await handle.createWritable();
    await writable.write(data as BlobPart);
    await writable.close();
    return true;
  } catch {
    return false;
  }
}

/** Dialog "Zapisz jako" (Chrome/Edge); null gdy niedostepny albo anulowany. */
export async function pickSaveHandle(suggestedName: string): Promise<FileHandleLike | null> {
  const w = window as PickerWindow;
  if (!w.showSaveFilePicker) return null;
  try {
    return await w.showSaveFilePicker({ suggestedName, types: pdfPickerTypes });
  } catch {
    return null;
  }
}

/** Otwiera dialog wyboru pliku i zwraca pierwszy wybrany plik (lub null). */
export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.style.display = "none";
    let settled = false;
    const finish = (file: File | null) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(file);
    };
    input.addEventListener("change", () => finish(input.files?.[0] ?? null));
    // Anulowanie dialogu (focus wraca bez change) - rozwiazujemy null po czasie.
    window.addEventListener(
      "focus",
      () => setTimeout(() => finish(null), 500),
      { once: true }
    );
    document.body.appendChild(input);
    input.click();
  });
}
