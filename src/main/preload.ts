// Pont minimal et typé entre l'interface et le processus principal.

import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('ambon', {
  exporterPdf: (o: { type: 'pdf-impression' | 'pdf-leger'; nom: string }) => ipcRenderer.invoke('exporter-pdf', o),
  exporterPng: (o: { pages: string[]; nom: string; base: string }) => ipcRenderer.invoke('exporter-png', o),
});
