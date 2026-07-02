DROP TABLE IF EXISTS `round`;

CREATE TABLE IF NOT EXISTS `turn` (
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
