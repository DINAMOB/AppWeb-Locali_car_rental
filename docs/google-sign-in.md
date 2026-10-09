# Connexion avec Google

Le code est prêt. Le bouton « Continuer avec Google » n'apparaît que lorsque
`GOOGLE_CLIENT_ID` et `GOOGLE_CLIENT_SECRET` sont renseignés dans `.env`.

## 1. Créer les identifiants (Google Cloud Console)

Avec le compte Google de l'agence, sur https://console.cloud.google.com :

1. **Créer un projet** (ou réutiliser celui de Cloud Run), par exemple « Locali ».
2. **Écran de consentement OAuth** (« Google Auth Platform » → « Branding ») :
   - Type d'utilisateur : **Externe** (les clients ne sont pas dans le Workspace de l'agence).
   - Nom de l'application : Locali ; e-mail d'assistance ; logo (`public/brand/logo.png`).
   - Domaines autorisés : le domaine de production (ex. `locali.re`).
   - Liens vers la politique de confidentialité et les CGL (obligatoires pour publier, voir
     `docs/legal.md`).
   - Scopes : uniquement `openid`, `email`, `profile` (ce sont ceux que demande Better Auth ;
     ils ne nécessitent pas de vérification approfondie par Google).
3. **Créer un client OAuth** (« Clients » → « Créer un client ») :
   - Type : **Application Web**.
   - Origines JavaScript autorisées : `http://localhost:3000`, puis l'URL de production.
   - URI de redirection autorisés :
     - `http://localhost:3000/api/auth/callback/google`
     - `https://<domaine-de-production>/api/auth/callback/google`
4. Copier l'**ID client** et le **code secret** dans `.env` :

   ```env
   GOOGLE_CLIENT_ID="xxxxxxxx.apps.googleusercontent.com"
   GOOGLE_CLIENT_SECRET="GOCSPX-xxxxxxxx"
   ```

5. Redémarrer `npm run dev`.

## 2. Mode test, puis publication

Tant que l'application est en mode **Test**, seuls les comptes ajoutés dans
« Audience » → « Utilisateurs test » peuvent se connecter. Avant le lancement, cliquer sur
**Publier l'application** : avec les seuls scopes `openid email profile`, aucune revue de
sécurité n'est demandée par Google.

## 3. Production

- Le secret ne va jamais dans le code ni dans Git : le mettre dans les variables du service
  (Secret Manager sur Cloud Run, fichier `.env` protégé sur un VPS).
- `BETTER_AUTH_URL` doit être l'URL publique exacte (https), sinon Google refuse la redirection.

## Comportement de l'app

| Situation                                      | Résultat                                                                         |
| ---------------------------------------------- | -------------------------------------------------------------------------------- |
| Nouvel utilisateur Google                      | Compte créé, rôle `CLIENT`, e-mail considéré comme vérifié                       |
| Compte e-mail existant, **e-mail vérifié**     | Google est lié au compte existant                                                |
| Compte e-mail existant, **e-mail non vérifié** | Refusé (`account_not_linked`) : message invitant à se connecter par mot de passe |
| L'utilisateur annule chez Google               | Retour sur la page de connexion avec un message                                  |

Le refus du 3e cas est volontaire (option `requireLocalEmailVerified` de Better Auth) : sans
lui, quelqu'un pourrait créer un compte avec l'e-mail d'un tiers, attendre que ce tiers se
connecte avec Google, puis garder l'accès avec son propre mot de passe. Pour lever ce cas, il
faudra ajouter la vérification d'e-mail à l'inscription.
