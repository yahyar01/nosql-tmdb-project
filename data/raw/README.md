# Dossier du CSV brut

Place ici le fichier CSV téléchargé sur Kaggle :
https://www.kaggle.com/datasets/asaniczka/tmdb-movies-dataset-2023-930k-movies

Le nom attendu par défaut est `TMDB_movie_dataset_v11.csv`.
Si ton fichier s'appelle autrement, passe son chemin en argument :

    node scripts/extract.js data/raw/MON_FICHIER.csv

Ce CSV n'est pas versionné dans Git (trop gros). Le fichier `data/films.json`
(20 000 films nettoyés) EST dans Git : le CSV n’est donc pas nécessaire pour lancer le projet.
