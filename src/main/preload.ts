// Pont minimal et typé entre l'interface et le processus principal.

import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('ambon', {
  exporterPdf: (o: { type: 'pdf-impression' | 'pdf-leger'; nom: string }) => ipcRenderer.invoke('exporter-pdf', o),
  exporterPng: (o: { pages: string[]; nom: string; base: string }) => ipcRenderer.invoke('exporter-png', o),
});

contextBridge.exposeInMainWorld('ambonBdd', {
  lister: (c: string) => ipcRenderer.invoke('bdd:lister', c),
  enregistrer: (c: string, fiche: unknown) => ipcRenderer.invoke('bdd:enregistrer', c, fiche),
  supprimer: (c: string, id: string) => ipcRenderer.invoke('bdd:supprimer', c, id),
  sauvegarder: () => ipcRenderer.invoke('bdd:sauvegarder'),
  emplacement: () => ipcRenderer.invoke('bdd:emplacement'),
});

contextBridge.exposeInMainWorld('ambonAelf', {
  messes: (date: string, zone: string) => ipcRenderer.invoke('aelf:messes', date, zone),
});
