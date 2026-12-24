// Pont minimal et typé entre l'interface et le processus principal.

import { contextBridge, ipcRenderer, webUtils } from 'electron';

contextBridge.exposeInMainWorld('ambon', {
  exporterPdf: (o: { type: 'pdf-impression' | 'pdf-leger'; nom: string }) => ipcRenderer.invoke('exporter-pdf', o),
  exporterPng: (o: { pages: string[]; nom: string; base: string }) => ipcRenderer.invoke('exporter-png', o),
});

contextBridge.exposeInMainWorld('ambonBdd', {
  lister: (c: string) => ipcRenderer.invoke('bdd:lister', c),
  enregistrer: (c: string, fiche: unknown) => ipcRenderer.invoke('bdd:enregistrer', c, fiche),
  enregistrerLot: (lot: { collection: string; fiche: unknown }[]) => ipcRenderer.invoke('bdd:enregistrer-lot', lot),
  supprimer: (c: string, id: string) => ipcRenderer.invoke('bdd:supprimer', c, id),
  sauvegarder: () => ipcRenderer.invoke('bdd:sauvegarder'),
  copieMigration: () => ipcRenderer.invoke('bdd:copie-migration'),
  emplacement: () => ipcRenderer.invoke('bdd:emplacement'),
});

contextBridge.exposeInMainWorld('ambonImport', {
  ouvrirOriginal: (fichier: File) => ipcRenderer.invoke('import:ouvrir', webUtils.getPathForFile(fichier)),
});

contextBridge.exposeInMainWorld('ambonArchives', {
  commencer: () => ipcRenderer.invoke('archives:commencer'),
  ajouter: (fichier: File, fiche: unknown) => ipcRenderer.invoke('archives:ajouter', webUtils.getPathForFile(fichier), fiche),
  terminer: () => ipcRenderer.invoke('archives:terminer'),
  ouvrir: (id: string) => ipcRenderer.invoke('archives:ouvrir', id),
});

contextBridge.exposeInMainWorld('ambonConvertisseur', {
  etat: () => ipcRenderer.invoke('convertisseur:etat'),
  preparer: () => ipcRenderer.invoke('convertisseur:preparer'),
  annuler: () => ipcRenderer.invoke('convertisseur:annuler'),
  commencer: (premier: File, niveaux: number, ppp: number) => ipcRenderer.invoke('convertisseur:commencer', webUtils.getPathForFile(premier), niveaux, ppp),
  convertir: (fichier: File, sousDossiers: string[]) => ipcRenderer.invoke('convertisseur:convertir', webUtils.getPathForFile(fichier), sousDossiers),
  terminer: (bilan: string) => ipcRenderer.invoke('convertisseur:terminer', bilan),
  ouvrir: () => ipcRenderer.invoke('convertisseur:ouvrir'),
  surProgression: (f: (p: { etape: string; recus: number; total: number }) => void) => {
    const ecouteur = (_e: unknown, p: { etape: string; recus: number; total: number }) => f(p);
    ipcRenderer.on('convertisseur:progression', ecouteur);
    return () => void ipcRenderer.removeListener('convertisseur:progression', ecouteur);
  },
});

contextBridge.exposeInMainWorld('ambonMaj', {
  version: () => ipcRenderer.invoke('maj:version'),
  verifier: (manuel: boolean) => ipcRenderer.invoke('maj:verifier', manuel),
  telecharger: () => ipcRenderer.invoke('maj:telecharger'),
  annuler: () => ipcRenderer.invoke('maj:annuler'),
  ignorer: (version: string) => ipcRenderer.invoke('maj:ignorer', version),
  reglages: () => ipcRenderer.invoke('maj:reglages'),
  definirAuto: (auto: boolean) => ipcRenderer.invoke('maj:auto', auto),
  redemarrer: () => ipcRenderer.invoke('maj:redemarrer'),
  surProgression: (f: (p: { pourcent: number; transferes: number; total: number }) => void) => {
    const ecouteur = (_e: unknown, p: { pourcent: number; transferes: number; total: number }) => f(p);
    ipcRenderer.on('maj:progression', ecouteur);
    return () => void ipcRenderer.removeListener('maj:progression', ecouteur);
  },
});
