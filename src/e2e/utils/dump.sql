SET FOREIGN_KEY_CHECKS=0;

DROP TABLE IF EXISTS `transaction`;
DROP TABLE IF EXISTS `turn`;
DROP TABLE IF EXISTS `match`;
DROP TABLE IF EXISTS `wallet`;
DROP TABLE IF EXISTS `player`;

SET FOREIGN_KEY_CHECKS=1;

CREATE TABLE player (
    id                INT UNSIGNED    NOT NULL AUTO_INCREMENT,
    uuid              VARCHAR(64)     NOT NULL,
    username          VARCHAR(64)     NOT NULL,
    games_played      INT UNSIGNED    NOT NULL DEFAULT 0,
    won_games         INT UNSIGNED    NOT NULL DEFAULT 0,
    lost_games        INT UNSIGNED    NOT NULL DEFAULT 0,
    is_bot            TINYINT(1)      NOT NULL DEFAULT 0,
    coins_balance     INT             NOT NULL DEFAULT 100,
    last_daily_claim  DATETIME        NULL     DEFAULT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_player_uuid (uuid)
);

CREATE TABLE `match` (
    id          INT UNSIGNED     NOT NULL AUTO_INCREMENT,
    player1_id  INT UNSIGNED     NOT NULL,
    player2_id  INT UNSIGNED     NOT NULL,
    grid_size   TINYINT UNSIGNED NOT NULL DEFAULT 3,
    best_of     TINYINT UNSIGNED NOT NULL DEFAULT 1,
    coins_bet   INT UNSIGNED     NOT NULL DEFAULT 0,
    mode        VARCHAR(20)      NOT NULL DEFAULT 'pvp',
    winner_id   INT UNSIGNED     NULL,
    status      VARCHAR(20)      NOT NULL DEFAULT 'waiting',
    created_at  DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ended_at    DATETIME         NULL,
    PRIMARY KEY (id),
    CONSTRAINT fk_match_player1
        FOREIGN KEY (player1_id) REFERENCES player (id),
    CONSTRAINT fk_match_player2
        FOREIGN KEY (player2_id) REFERENCES player (id),
    CONSTRAINT fk_match_winner
        FOREIGN KEY (winner_id) REFERENCES player (id)
);

CREATE TABLE `turn` (
    id             INT UNSIGNED     NOT NULL AUTO_INCREMENT,
    match_id       INT UNSIGNED     NOT NULL,
    match_round    TINYINT UNSIGNED NOT NULL,
    player         VARCHAR(2)       NOT NULL,
    dice_value     TINYINT UNSIGNED NOT NULL,
    column_index   TINYINT UNSIGNED NOT NULL,
    board_state    JSON             NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT fk_turn_match
        FOREIGN KEY (match_id) REFERENCES `match` (id)
        ON DELETE CASCADE
);

CREATE TABLE `transaction` (
    id         INT UNSIGNED    NOT NULL AUTO_INCREMENT,
    player_id  INT UNSIGNED    NOT NULL,
    match_id   INT UNSIGNED    NOT NULL,
    amount     INT             NOT NULL,
    type       VARCHAR(20)     NOT NULL,
    created_at DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    CONSTRAINT fk_transaction_player
        FOREIGN KEY (player_id) REFERENCES player (id),
    CONSTRAINT fk_transaction_match
        FOREIGN KEY (match_id) REFERENCES `match` (id)
);

INSERT INTO player (uuid, username, games_played, won_games, lost_games, is_bot)
VALUES
    ('bot-easy',   'Bot Easy',   0, 0, 0, 1),
    ('bot-medium', 'Bot Medium', 0, 0, 0, 1),
    ('bot-hard',   'Bot Hard',   0, 0, 0, 1);
