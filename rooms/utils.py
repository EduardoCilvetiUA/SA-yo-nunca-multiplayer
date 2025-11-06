import re

# List of banned words for content filtering
BANNED_WORDS = [
    'fuck', 'shit', 'bitch', 'ass', 'damn',
    'puta', 'mierda', 'pendejo', 'idiota', 'estupido'
]

# Compile regex pattern for efficient matching
BANNED_PATTERN = re.compile(
    r'\b(' + '|'.join(re.escape(word) for word in BANNED_WORDS) + r')\b',
    re.IGNORECASE
)


def filter_content(text):
    """
    Filter content by replacing banned words with asterisks
    Returns filtered text and whether it was modified
    """
    if not text:
        return text, False

    filtered_text = BANNED_PATTERN.sub(lambda m: '*' * len(m.group(0)), text)
    was_filtered = filtered_text != text

    return filtered_text, was_filtered


def validate_nickname(nickname):
    """
    Validate nickname
    Returns (is_valid, error_message)
    """
    if not nickname:
        return False, "Nickname is required"

    if len(nickname) < 2:
        return False, "Nickname must be at least 2 characters"

    if len(nickname) > 50:
        return False, "Nickname must be less than 50 characters"

    # Check for valid characters (alphanumeric, spaces, basic punctuation)
    if not re.match(r'^[a-zA-Z0-9\s_-]+$', nickname):
        return False, "Nickname contains invalid characters"

    return True, None


def validate_room_settings(lives, rounds):
    """
    Validate room game settings
    Returns (is_valid, error_message)
    """
    if not isinstance(lives, int) or lives < 3 or lives > 5:
        return False, "Lives must be between 3 and 5"

    if not isinstance(rounds, int) or rounds < 5 or rounds > 20:
        return False, "Rounds must be between 5 and 20"

    return True, None
