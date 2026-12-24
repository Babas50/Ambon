; Désinstallation d'Ambon : retire aussi le moteur de conversion (docs/CONVERTISSEUR.md), mais pas lors d'une mise à jour.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    RMDir /r "$LOCALAPPDATA\Ambon moteur"
  ${endIf}
!macroend
