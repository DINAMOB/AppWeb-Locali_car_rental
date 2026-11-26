# Stockage des photos

Les photos du dossier véhicule (états des lieux, dégâts, réparations) sont rangées dans un
**bucket S3 privé**. Aucune n'est publique : le site les relit et les sert lui-même par
`/api/photos/<id>`, après avoir vérifié qui les demande.

| Qui                   | Voit                                                                                                     |
| --------------------- | -------------------------------------------------------------------------------------------------------- |
| Administrateur        | Toutes les photos                                                                                        |
| Client                | Les photos des états des lieux de **ses** réservations, et des dégâts constatés dans ces états des lieux |
| Tout le monde d'autre | Rien (404)                                                                                               |

Les photos de réparation et les dégâts signalés hors location restent réservés à l'agence.

Les **documents numérisés** au comptoir (permis, contrat signé sur papier, factures) sont des PDF sous le préfixe `scans/`, servis par `/api/scans/<id>` au seul personnel qui a le droit du type de document (`src/server/scans.ts`). Le permis est effacé dès qu'il est validé ou refusé.

Seule exception : les **photos de la flotte**, publiques par nature. Elles sont sous le préfixe `vehicles/` et servies par `/api/vehicle-photos/<nom>`, qui ne lit que ce préfixe. Le bucket, lui, reste privé.

## En local

`npm run db:up` (ou `npm run setup`) lance **S3Mock**, un faux S3 dans Docker (service
`storage` de `docker-compose.yml`). Le bucket `locali-photos` est créé au démarrage et les
fichiers sont conservés dans le volume `storage-data`. Les valeurs de `.env.example` pointent
dessus ; rien ne sort de la machine.

## En production

N'importe quel fournisseur compatible S3, **bucket privé hébergé dans l'Union européenne**
(Scaleway, OVH, AWS `eu-west-3`…). Seules les variables d'environnement changent :

| Variable               | Exemple                       | Remarque                                   |
| ---------------------- | ----------------------------- | ------------------------------------------ |
| `S3_BUCKET`            | `locali-photos`               | Vide = envoi de photos désactivé           |
| `S3_REGION`            | `fr-par`, `eu-west-3`         |                                            |
| `S3_ENDPOINT`          | `https://s3.fr-par.scw.cloud` | Vide pour AWS                              |
| `S3_ACCESS_KEY_ID`     |                               | Clé limitée à ce bucket                    |
| `S3_SECRET_ACCESS_KEY` |                               | Secret : jamais dans le dépôt              |
| `S3_FORCE_PATH_STYLE`  | `false`                       | `true` seulement si le fournisseur l'exige |

À faire chez le fournisseur : bucket **non public**, chiffrement au repos activé, clé d'accès
limitée à ce seul bucket, contrat de traitement des données (DPA) signé (`docs/legal.md`).

## Envoi des photos

- 8 photos au maximum par envoi (`MAX_INSPECTION_PHOTOS`, `src/lib/uploads.ts`).
- Le navigateur réduit chaque photo (1 600 px de côté, JPEG) avant l'envoi : une photo de
  téléphone de 4 à 10 Mo passe à environ 300 Ko (`src/components/fleet-care/photo-picker.tsx`).
- Le serveur vérifie le vrai type de chaque fichier d'après ses premiers octets (JPEG, PNG,
  WebP), pas d'après son nom, et refuse au-delà de 8 Mo.
- Si l'enregistrement en base échoue, les photos déjà envoyées sont supprimées du bucket.
