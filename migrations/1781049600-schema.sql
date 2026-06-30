CREATE TABLE IF NOT EXISTS player (
    id            INT UNSIGNED    NOT NULL AUTO_INCREMENT,
    uuid          VARCHAR(64)     NOT NULL,
    username      VARCHAR(64)     NOT NULL,
    games_played  INT UNSIGNED    NOT NULL DEFAULT 0,
    won_games     INT UNSIGNED    NOT NULL DEFAULT 0,
    lost_games    INT UNSIGNED    NOT NULL DEFAULT 0,
    is_bot        TINYINT(1)      NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    UNIQUE KEY uq_player_uuid (uuid)
);

CREATE TABLE IF NOT EXISTS wallet (
    id              INT UNSIGNED    NOT NULL AUTO_INCREMENT,
    player_id       INT UNSIGNED    NOT NULL,
    current_balance INT             NOT NULL DEFAULT 0,
    updated_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP
                                    ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_wallet_player (player_id),
    CONSTRAINT fk_wallet_player
        FOREIGN KEY (player_id) REFERENCES player (id)
        ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS `match` (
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

CREATE TABLE IF NOT EXISTS round (
    id           INT UNSIGNED     NOT NULL AUTO_INCREMENT,
    match_id     INT UNSIGNED     NOT NULL,
    round_number TINYINT UNSIGNED NOT NULL,
    state        JSON             NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_round_match_number (match_id, round_number),
    CONSTRAINT fk_round_match
        FOREIGN KEY (match_id) REFERENCES `match` (id)
        ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS `transaction` (
    id         INT UNSIGNED    NOT NULL AUTO_INCREMENT,
    wallet_id  INT UNSIGNED    NOT NULL,
    match_id   INT UNSIGNED    NOT NULL,
    amount     INT             NOT NULL,
    type       VARCHAR(20)     NOT NULL,
    created_at DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    CONSTRAINT fk_transaction_wallet
        FOREIGN KEY (wallet_id) REFERENCES wallet (id),
    CONSTRAINT fk_transaction_match
        FOREIGN KEY (match_id) REFERENCES `match` (id)
);
