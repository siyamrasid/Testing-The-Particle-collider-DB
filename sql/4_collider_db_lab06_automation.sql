

USE collider_db;
DROP PROCEDURE IF EXISTS GetHighEnergyCollisions;
DROP PROCEDURE IF EXISTS GetCollisionsAboveEnergy;
DROP PROCEDURE IF EXISTS CountFlaggedCollisions;
DROP PROCEDURE IF EXISTS GetRunEnergyStats;
DROP PROCEDURE IF EXISTS ClassifyCollisionEnergy;
DROP PROCEDURE IF EXISTS RunColliderResearchReport;

DELIMITER $$

-- Task 1: No parameters. Reusable report for collisions > 50 GeV.
CREATE PROCEDURE GetHighEnergyCollisions()
BEGIN
    SELECT
        ce.event_id,
        ce.collision_timestamp,
        ce.total_energy,
        ce.is_flagged,
        d.name AS detector_name,
        r.run_number
    FROM collisionevent AS ce
    LEFT JOIN detector AS d ON d.detector_id = ce.detector_id
    LEFT JOIN run AS r ON r.run_id = ce.run_id
    WHERE ce.total_energy > 50
    ORDER BY ce.total_energy DESC;
END$$

-- Task 2: IN parameter. Caller chooses the minimum energy.
CREATE PROCEDURE GetCollisionsAboveEnergy(IN p_min_energy DOUBLE)
BEGIN
    IF p_min_energy IS NULL OR p_min_energy < 0 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Minimum energy must be zero or greater.';
    ELSE
        SELECT event_id, run_id, detector_id, collision_timestamp,
               total_energy, is_flagged
        FROM collisionevent
        WHERE total_energy >= p_min_energy
        ORDER BY total_energy DESC;
    END IF;
END$$

-- Task 3: OUT parameter. Return the number of flagged events.
CREATE PROCEDURE CountFlaggedCollisions(OUT p_flagged_count INT)
BEGIN
    SELECT COUNT(*)
      INTO p_flagged_count
    FROM flaggedevent;
END$$

-- Task 4: IN + OUT parameters. Statistics for one run.
CREATE PROCEDURE GetRunEnergyStats(
    IN p_run_id INT,
    OUT p_event_count INT,
    OUT p_avg_energy DOUBLE,
    OUT p_max_energy DOUBLE
)
BEGIN
    SELECT COUNT(*), AVG(total_energy), MAX(total_energy)
      INTO p_event_count, p_avg_energy, p_max_energy
    FROM collisionevent
    WHERE run_id = p_run_id;
END$$

-- Task 5: IF / ELSEIF / ELSE classification for one collision.
CREATE PROCEDURE ClassifyCollisionEnergy(
    IN p_event_id INT,
    OUT p_classification VARCHAR(30)
)
BEGIN
    DECLARE v_energy DOUBLE DEFAULT NULL;
    DECLARE v_found INT DEFAULT 0;

    SELECT COUNT(*)
      INTO v_found
    FROM collisionevent
    WHERE event_id = p_event_id;

    IF v_found = 0 THEN
        SET p_classification = 'NOT_FOUND';
    ELSE
        SELECT total_energy
          INTO v_energy
        FROM collisionevent
        WHERE event_id = p_event_id;

        IF v_energy IS NULL THEN
            SET p_classification = 'UNKNOWN';
        ELSEIF v_energy >= 100 THEN
            SET p_classification = 'ULTRA_HIGH';
        ELSEIF v_energy >= 50 THEN
            SET p_classification = 'HIGH';
        ELSE
            SET p_classification = 'STANDARD';
        END IF;
    END IF;
END$$

CREATE PROCEDURE RunColliderResearchReport()
BEGIN
    -- Result set 1: top 20 highest-energy collisions.
    SELECT event_id, run_id, detector_id, collision_timestamp,
           total_energy, is_flagged
    FROM collisionevent
    ORDER BY total_energy DESC
    LIMIT 20;

    -- Result set 2: event count and average energy per detector.
    SELECT d.detector_id, d.name AS detector_name,
           COUNT(ce.event_id) AS event_count,
           ROUND(AVG(ce.total_energy), 3) AS average_energy
    FROM detector AS d
    LEFT JOIN collisionevent AS ce ON ce.detector_id = d.detector_id
    GROUP BY d.detector_id, d.name
    ORDER BY event_count DESC;

    -- Result set 3: researchers and their recorded analyses.
    SELECT r.researcher_id, r.full_name,
           COUNT(ar.analysis_id) AS analysis_count,
           MAX(ar.result_date) AS latest_analysis
    FROM researcher AS r
    LEFT JOIN analysisresult AS ar
           ON ar.researcher_id = r.researcher_id
    GROUP BY r.researcher_id, r.full_name
    ORDER BY analysis_count DESC, r.full_name;
END$$

DELIMITER ;

CREATE TABLE IF NOT EXISTS collision_energy_audit (
    audit_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    event_id INT NOT NULL,
    old_energy DOUBLE DEFAULT NULL,
    new_energy DOUBLE DEFAULT NULL,
    old_is_flagged TINYINT(1) NOT NULL,
    new_is_flagged TINYINT(1) NOT NULL,
    changed_by VARCHAR(255) NOT NULL,
    changed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_collision_energy_audit_event (event_id),
    INDEX idx_collision_energy_audit_changed_at (changed_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

DROP TRIGGER IF EXISTS trg_validate_collision_before_insert;
DROP TRIGGER IF EXISTS trg_validate_collision_before_update;

-- Task 9: AFTER UPDATE audit trail.
DROP TRIGGER IF EXISTS trg_audit_collision_after_update;

DELIMITER $$

CREATE TRIGGER trg_validate_collision_before_insert
BEFORE INSERT ON collisionevent
FOR EACH ROW
BEGIN
    IF NEW.total_energy < 0 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Collision energy cannot be negative.';
    END IF;
    IF NEW.total_energy > 50 THEN
        SET NEW.is_flagged = 1;
    ELSE
        SET NEW.is_flagged = 0;
    END IF;
END$$

CREATE TRIGGER trg_validate_collision_before_update
BEFORE UPDATE ON collisionevent
FOR EACH ROW
BEGIN
    IF NEW.total_energy < 0 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Collision energy cannot be negative.';
    END IF;
    IF NEW.total_energy IS NOT NULL AND NEW.total_energy > 50 THEN
        SET NEW.is_flagged = 1;
    ELSE
        SET NEW.is_flagged = 0;
    END IF;
END$$

CREATE TRIGGER trg_audit_collision_after_update
AFTER UPDATE ON collisionevent
FOR EACH ROW
BEGIN
    IF NOT (OLD.total_energy <=> NEW.total_energy)
       OR OLD.is_flagged <> NEW.is_flagged THEN

        INSERT INTO collision_energy_audit
            (event_id, old_energy, new_energy,
             old_is_flagged, new_is_flagged, changed_by)
        VALUES
            (OLD.event_id, OLD.total_energy, NEW.total_energy,
             OLD.is_flagged, NEW.is_flagged, USER());

        -- Keep the existing flaggedevent table as a history of
        -- threshold-crossing events. Do not delete earlier flag records.
        IF (OLD.total_energy IS NULL OR OLD.total_energy <= 50)
           AND NEW.total_energy > 50 THEN
            INSERT INTO flaggedevent (event_id, trigger_reason)
            VALUES (
                NEW.event_id,
                CONCAT('High energy after update: ',
                       ROUND(NEW.total_energy, 2), ' GeV exceeds 50 GeV')
            );
        END IF;
    END IF;
END$$

DELIMITER ;
