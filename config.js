/**
 * Wedding Invitation – Central Configuration
 * ============================================
 * Edit this file to customise the invitation for a different couple.
 * Every text, date, colour, and link lives here so the HTML/CSS/JS
 * files never need to be touched for basic personalisation.
 */

const WEDDING_CONFIG = {
  /* ── Couple ─────────────────────────────────────── */
  bride: {
    firstName: 'אריאל',
    lastName: 'ונונו',
    fullName: 'אריאל ונונו',
  },
  groom: {
    firstName: 'אריאל',
    lastName: 'בעזוב',
    fullName: 'אריאל בעזוב',
  },
  coupleDisplayShort: 'אריאל ואריאל',

  /* ── Date & Time ────────────────────────────────── */
  date: {
    iso: '2027-02-24',          // YYYY-MM-DD
    display: '24.02.2027',
    dayOfWeek: 'יום רביעי',
    timezone: 'Asia/Jerusalem',
  },
  schedule: [
    { time: '19:30', label: 'קבלת פנים', icon: '🥂' },
    { time: '20:30', label: 'חופה וקידושין', icon: '💍' },
    { time: '21:15', label: 'יאמה ברדק!', icon: '🎉' },
  ],
  // The countdown target – reception start in Israel time
  countdownTarget: '2027-02-24T19:30:00',

  /* ── Venue ──────────────────────────────────────── */
  venue: {
    name: 'YARA — יארה',
    city: 'חדרה',
    address: 'רחוב צה״ל 8, חדרה',
    lat: 32.4340,
    lng: 34.9196,
    wazeLink: 'https://waze.com/ul?q=YARA%20%D7%99%D7%90%D7%A8%D7%94%20%D7%97%D7%93%D7%A8%D7%94&navigate=yes',
    googleMapsLink: 'https://www.google.com/maps/search/YARA+%D7%99%D7%90%D7%A8%D7%94+%D7%97%D7%93%D7%A8%D7%94',
  },

  /* ── Texts ──────────────────────────────────────── */
  texts: {
    envelopeBlessing: 'בשם ה׳ נעשה ונצליח',
    envelopeCta: 'געו לפתיחת ההזמנה',
    envelopeSkip: 'דלגו לפרטים',

    heroSouls: 'שתי נשמות שחיפשו זו את זו – ומצאו',
    heroStory: 'וברוך ה׳, הסיפור שלנו מגיע אל החופה',
    heroScroll: 'גללו מטה',

    invitationTitle: 'בשעה טובה ומוצלחת, אנחנו מתחתנים!',
    invitationBody: 'הלב שלנו לא יהיה שלם בלעדיכם – בואו לשמוח איתנו ברגע שחיכינו לו כל החיים.',

    countdownTitle: 'כל שנייה מקרבת אותנו אל החופה',
    countdownLabels: { days: 'ימים', hours: 'שעות', minutes: 'דקות', seconds: 'שניות' },
    addToCalendar: 'הוסיפו ליומן',

    timelineTitle: 'מהלך האירוע',

    venueTitle: 'כאן חוגגים',
    venueNavigate: 'נווטו אלינו',

    rsvpTitle: 'תבואו לחגוג איתנו?',
    rsvpSubtitle: 'אשרו הגעה כדי שנוכל להתכונן לקראתכם.',
    rsvpButton: 'לאישור הגעה',
    rsvpFields: {
      name: 'שם מלא',
      phone: 'מספר טלפון',
      attending: 'מגיעים',
      notAttending: 'לא מגיעים',
      guests: 'מספר אורחים (כולל אותך)',
      notes: 'הערות',
      submit: 'שליחה',
    },
    rsvpSuccess: 'תודה! קיבלנו את אישור ההגעה שלכם 💕',
    rsvpError: 'אופס, משהו השתבש. נסו שוב בבקשה.',
    rsvpAlreadySubmitted: 'כבר קיבלנו את התשובה שלכם. רוצים לעדכן?',

    footerMessage: 'מחכים לחבק אתכם, באהבה גדולה',
  },

  /* ── Design Tokens ──────────────────────────────── */
  design: {
    colors: {
      ivory: '#FAF5EF',
      ivoryLight: '#FDF9F4',
      burgundy: '#7A2E3A',
      burgundyDark: '#5C1E2A',
      burgundyLight: '#9B4D5A',
      green: '#6B7F5E',
      greenLight: '#8FA87A',
      stone: '#A09484',
      stoneLight: '#C4B8A8',
      gold: '#B8944C',
      goldLight: '#D4B876',
      parchment: '#F0E6D4',
      text: '#3A2F28',
      textLight: '#6B5E52',
    },
    fonts: {
      heading: "'Frank Ruhl Libre', 'David Libre', serif",
      body: "'Heebo', 'Assistant', sans-serif",
    },
  },

  /* ── RSVP Backend (Phase 2) ─────────────────────── */
  rsvp: {
    // Set to true when backend is connected
    backendEnabled: true,
    // Google Apps Script web app (writes to the sheet "אישורי הגעה – חתונת אריאל ואריאל")
    endpoint: 'https://script.google.com/macros/s/AKfycbwl-sh6PFiwFG_REG5AzNcCUS_LqhchQWSFEX7ZpKETW3v7RZDw5dsf4NU3qZrjzwsNVg/exec',
  },

  /* ── Calendar Event ─────────────────────────────── */
  calendar: {
    title: 'החתונה של אריאל ואריאל 💕',
    description: 'חתונה של אריאל ונונו ואריאל בעזוב',
    location: 'YARA — יארה, רחוב צה״ל 8, חדרה',
    startDateTime: '2027-02-24T19:30:00',
    endDateTime: '2027-02-25T01:00:00',
  },
};

// Freeze to prevent accidental mutation
Object.freeze(WEDDING_CONFIG);
