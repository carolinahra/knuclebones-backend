ALTER TABLE player
    ADD COLUMN coins_balance    INT      NOT NULL DEFAULT 100,
    ADD COLUMN last_daily_claim DATETIME NULL     DEFAULT NULL;

UPDATE player p
    INNER JOIN wallet w ON w.player_id = p.id
    SET p.coins_balance = w.current_balance;

ALTER TABLE `transaction`
    DROP FOREIGN KEY fk_transaction_wallet;

ALTER TABLE `transaction`
    CHANGE COLUMN wallet_id player_id INT UNSIGNED NOT NULL;

UPDATE `transaction` t
    INNER JOIN wallet w ON w.id = t.player_id
    SET t.player_id = w.player_id;

ALTER TABLE `transaction`
    ADD CONSTRAINT fk_transaction_player
        FOREIGN KEY (player_id) REFERENCES player (id);

DROP TABLE IF EXISTS wallet;
