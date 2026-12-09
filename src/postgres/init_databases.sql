-- Runs once, on first start of the postgres container (empty volume).
-- Creates one database per service; each service only ever connects to its own.
CREATE DATABASE game_db;
CREATE DATABASE knowledge_db;
CREATE DATABASE social_db;
