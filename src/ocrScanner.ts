import { registerPlugin, type PluginListenerHandle } from "@capacitor/core";

export type OcrNumberEvent = { itsnumber: string };
export type OcrSubmitEvent = { itsnumber: string; submittedName: string };
export type OcrErrorEvent = { message: string };

type ItsOcrScannerPlugin = {
  start(): Promise<void>;
  stop(): Promise<void>;
  setLookupResult(options: { itsnumber: string; name: string }): Promise<void>;
  setSubmissionResult(options: { success: boolean; message: string }): Promise<void>;
  addListener(eventName: "numberConfirmed", listener: (event: OcrNumberEvent) => void): Promise<PluginListenerHandle>;
  addListener(eventName: "submitRequested", listener: (event: OcrSubmitEvent) => void): Promise<PluginListenerHandle>;
  addListener(eventName: "scannerClosed", listener: () => void): Promise<PluginListenerHandle>;
  addListener(eventName: "scannerResumed", listener: () => void): Promise<PluginListenerHandle>;
  addListener(eventName: "scannerError", listener: (event: OcrErrorEvent) => void): Promise<PluginListenerHandle>;
};

export const ItsOcrScanner = registerPlugin<ItsOcrScannerPlugin>("ItsOcrScanner");
