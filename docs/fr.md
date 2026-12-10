# Bbox TV

Suivez le décodeur TV **Bbox Miami** de Bouygues Telecom depuis Gladys : la
chaîne en direct, l'application à l'écran et le volume. Gladys peut régler le
volume, couper le son, lancer une application, afficher un message sur la TV et
allumer le décodeur (Wake-on-LAN).

L'intégration utilise l'**API Bbox** locale du décodeur, celle que Bouygues
Telecom a documentée pour les développeurs de son programme BboxLab
(`http://<décodeur>:8080/api.bbox.lan/v0`). À ne pas confondre avec la box
internet Bbox : pour la box, voyez l'intégration **Bbox**.

> **Développée sans le matériel : vos retours sont les bienvenus.** Les
> réponses du décodeur viennent des SDK officiels de Bouygues Telecom et d'un
> client open source testé sur une vraie Bbox Miami. Dites-nous comment elle se
> comporte avec la vôtre :
> [github.com/guim31/gladys-bbox-tv/issues](https://github.com/guim31/gladys-bbox-tv/issues).

## Prérequis

- Un décodeur **Bbox Miami** (Android TV), sur le même réseau local que Gladys.
  Les décodeurs plus récents (Bbox 4K, Bbox TV 4K HDR) peuvent ne pas proposer
  cette API : l'action « Tester le décodeur » le dit.
- Gladys 5.3 ou plus récent.
- Facultatif : l'**adresse MAC** du décodeur, pour l'allumer depuis Gladys.
- Facultatif : un **App ID** et un **App Secret** de l'API Bbox, si votre
  décodeur les exige (voir plus bas).

## Configuration

- **Adresse du décodeur** : son adresse IP, visible dans l'interface de votre
  Bbox (appareils connectés). Réservez-la dans la Bbox pour qu'elle ne change
  pas. **Laissez-la vide** et Gladys cherche le décodeur sur le réseau (mDNS) ;
  l'écran d'installation demande cet accès au réseau.
- **Adresse MAC du décodeur** : facultative, pour allumer le décodeur par
  Wake-on-LAN (l'écran d'installation demande aussi cet accès). Le format est
  libre (`AA:BB:CC:DD:EE:FF`, `aa-bb-…`).
- **App ID** et **App Secret** : facultatifs. L'API Bbox était ouverte aux
  développeurs avec des identifiants fournis par Bouygues Telecom :
  l'intégration obtient alors un jeton du cloud de Bouygues (`api.bbox.fr`) et
  ouvre une session sur le décodeur. Sans eux, l'intégration parle directement
  au décodeur. S'il refuse (« App ID et App Secret nécessaires »), les
  identifiants sont indispensables.
- **Intervalle de lecture** : fréquence de lecture du décodeur, de 5 secondes à
  1 minute (10 secondes par défaut). Une lecture, ce sont trois petites
  requêtes sur le réseau local.
- **Langue des noms** : les noms des fonctionnalités (figés à l'ajout de
  l'appareil) et les textes envoyés par l'intégration.

Puis **Tester le décodeur** : il répond avec la chaîne ou l'application à
l'écran et le volume, ou dit ce qui ne va pas.

## Appareils

Un appareil par décodeur, dans l'onglet Découverte. Ses fonctionnalités :

- **Marche** : 1 quand le décodeur répond sur le réseau. L'allumer envoie un
  paquet Wake-on-LAN (adresse MAC nécessaire). L'API Bbox ne permet pas de
  mettre le décodeur en veille : l'éteindre est refusé, utilisez sa
  télécommande.
- **Numéro de chaîne** : le numéro de la chaîne en direct, 0 s'il n'y en a pas
  (menu, replay, une application). En lecture seule : l'API ne permet pas de
  changer de chaîne.
- **Chaîne** : le nom de la chaîne en direct, sinon l'application à l'écran.
- **Application** : l'application au premier plan (« BBOX TV » sur les chaînes
  en direct, Netflix, YouTube…).
- **Volume** : de 0 à 100, réglable.
- **Monter le volume** et **Baisser le volume** : 5 crans chacun.
- **Muet** : met le volume à 0, et rend le volume précédent la fois suivante.

Un décodeur qui ne répond plus est **éteint** après deux lectures, et son
badge indique « injoignable ».

## Widgets

### Bbox TV

L'état du décodeur, la chaîne ou l'application à l'écran, le volume, et les
boutons **Volume −**, **Volume +** et **Muet**. Quand le décodeur est éteint,
**Allumer** envoie le paquet Wake-on-LAN, si une adresse MAC est configurée
(un réglage le masque). Des réglages masquent aussi les boutons de volume et Muet.

### Applications Bbox

Quatre boutons qui lancent une application. Écrivez leurs noms dans les
réglages, comme sur l'accueil de la Bbox (majuscules et accents indifférents) :
Netflix, YouTube, france.tv et ARTE par défaut. L'application à l'écran est
cochée ; un nom que le décodeur ne connaît pas est signalé sous les boutons.

## Déclencheurs de scène

- **Chaîne changée** : le décodeur est passé sur une autre chaîne en direct.
  Filtres : le décodeur, le numéro de chaîne. Variables : nom du décodeur,
  numéro de chaîne, chaîne, numéro de la chaîne précédente, chaîne précédente.
- **Application ouverte** : une application passe au premier plan. Filtres :
  le décodeur, le nom exact de l'application. Variables : nom du décodeur,
  application, paquet Android. Le lanceur Android TV ne compte pas.

La première lecture après un démarrage n'est pas un événement.

## Actions de scène

- **Afficher un message sur la TV** : un court message par-dessus l'image (200
  caractères au plus).
- **Lancer une application** : par son nom, comme sur l'accueil de la Bbox.
  Sortie : l'application lancée.

Pour régler le volume dans une scène, utilisez « Contrôler un appareil » sur la
fonctionnalité **Volume**.

## Exemples de scènes

- On sonne : **Afficher un message sur la TV** « Quelqu'un sonne à la porte ».
- Soirée film : quand **Application ouverte** vaut Netflix, baisser les
  lumières.
- Journal de 20 h : quand **Chaîne changée** passe sur la chaîne 1, mettre le
  volume à 30.

## Dépannage

- **Ne répond pas (éteint, ou mauvaise adresse)** : vérifiez l'adresse, et que
  le décodeur est allumé. Un décodeur trouvé sur le réseau est recherché de
  nouveau quand il ne répond plus (nouvelle adresse IP).
- **Répond, mais pas avec l'API Bbox** : autre chose répond à cette adresse et
  ce port, ou le décodeur ne propose pas l'API (modèles récents).
- **Refuse l'accès : App ID et App Secret nécessaires** : le décodeur exige une
  session ; saisissez les identifiants.
- **Pas de jeton de Bouygues Telecom** : les identifiants sont faux, ou le
  cloud de Bouygues ne répond pas.
- **Allumer ne fait rien** : le Wake-on-LAN demande le plus souvent un décodeur
  branché en Ethernet, avec sa « veille réseau » activée.
- Plus de détails : lancez l'intégration avec `LOG_LEVEL=debug`.

## Limites

- **Ni touches de télécommande, ni changement de chaîne, ni veille** : l'API
  Bbox n'en a pas. La Bbox Miami est un décodeur Android TV : l'intégration
  **Android TV Remote** du store de Gladys envoie les touches de la
  télécommande (chaînes, flèches, veille) par le protocole Android TV, et
  fonctionne à côté de celle-ci.
- L'état de marche, c'est « répond sur le réseau » : un décodeur en veille
  légère peut encore répondre, et paraître allumé.
- Un seul décodeur par installation.
- L'App ID et l'App Secret sont fournis par Bouygues Telecom : l'intégration
  ne peut pas les fournir. Les SDK officiels ouvrent une session pour chaque
  appel : beaucoup de décodeurs les exigent sans doute, et Bouygues Telecom n'en
  délivre peut-être plus : sans eux, un tel décodeur reste sur « App ID et App
  Secret nécessaires ».
- Sans lien avec Bouygues Telecom. Bbox est une marque de Bouygues Telecom.
