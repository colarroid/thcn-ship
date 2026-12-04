/* ==========================================================================
   form-fields.js  (v2)
   EVERY field of the application form, defined as data.
   This is the single source of truth: form.js renders and validates the
   form from it, the eligibility checker on the scholarship page reads
   Step 1 from it, and form-fields.csv / HANDOVER.md are derived from it.

   Field properties
     id          unique key (also the key used in the saved answers)
     label       question shown to the applicant
     type        text | tel | email | url | number | money | radio | select
                 | textarea | checkbox | checkboxes | ranking | file | heading
     options     for radio / select / checkboxes: [{ value, label }]
     required    true | false
     requiredIf  condition (same format as showIf) that makes an optional field required
     showIf      condition that must be true for the field (or step) to appear
                 and be required. See "Conditions" below.
     validation  { ... } see "Validation keys" below
     help        short help text under the field
     endsOn      (Step 1 only) option values that end the form

   Conditions (showIf)
     { field, is }                       answer equals a value
     { field, isNot }                    answer differs from a value
     { field, in: [...] }                answer is one of several values
     { field, includes }                 a multi-answer field contains a value
     { field, includesAny: [...] }       a multi-answer field contains any value
     { field, countAtLeast: n }          a multi-answer field has n or more ticks
     { all: [cond, cond] }               every condition is true
   Steps can have a showIf too (a step that is hidden is skipped completely).

   Validation keys
     phoneNG            Nigerian number: 11 digits, starts with 0
     email              basic email format
     url                a web link (https://...)
     min / max          number range
     decimals           max decimal places for numbers
     integer            whole numbers only
     wordsMin / wordsMax  word-count range for textareas (live counter)
     maxLength          character limit
     lessOrEqualTo      money field must not exceed another field
     jamb               JAMB registration number (loose format check)
     distinctPhone      referee phone must differ from the applicant's and the other referee's
     differsFrom        select must differ from another select (second track)
     accept / maxMB     file types and size limit

   Admission ROUTE comes from Step 1, question "level":
     unilag100    = 100L, University of Lagos
     unilag_de200 = Direct Entry 200L, University of Lagos
     medilag200   = 200L, College of Medicine, University of Lagos (Idi-Araba)
   ========================================================================== */

(function () {
  'use strict';

  var YES_NO = [
    { value: 'Yes', label: 'Yes' },
    { value: 'No', label: 'No' }
  ];
  function opts(list) { return list.map(function (v) { return { value: v, label: v }; }); }

  /* Shorthand conditions */
  function ROUTE(r) { return { field: 'level', is: r }; }
  function HAS(o) { return { field: 'opportunities', includes: o }; }
  function HAS_ANY() { return { field: 'opportunities', includesAny: [].slice.call(arguments) }; }

  var UNILAG_100 = ROUTE('unilag100');
  var UNILAG_DE = ROUTE('unilag_de200');
  var UNILAG_ANY = { field: 'level', in: ['unilag100', 'unilag_de200'] };   /* 100L or DE 200L (not Medilag) */
  var MEDILAG_200 = ROUTE('medilag200');
  var FEES = HAS('fees');
  var LAPTOP = HAS('laptop');
  var INTERNSHIP = HAS('internship');
  var FEES_OR_LAPTOP = HAS_ANY('fees', 'laptop');

  var OPPORTUNITIES = [
    { value: 'fees', label: 'School fees', detail: '4 places' },
    { value: 'laptop', label: 'Laptop', detail: '2 places' },
    { value: 'internship', label: 'Internship & mentorship', detail: '10 places' }
  ];

  var TRACKS = opts([
    'ICT',
    'Photography & Videography',
    'Graphics Design',
    'Male Fashion',
    'Female Fashion',
    'Sales'
  ]);

  /* Faculty list: TO CONFIRM with the University of Lagos before go-live. */
  var FACULTIES = opts([
    'Arts',
    'Basic Medical Sciences (College of Medicine)',
    'Business Administration',
    'Clinical Sciences (College of Medicine)',
    'Dental Sciences (College of Medicine)',
    'Education',
    'Engineering',
    'Environmental Sciences',
    'Law',
    'Pharmacy',
    'Sciences',
    'Social Sciences',
    'Other'
  ]);

  var DOC_10MB = { accept: ['jpg', 'png', 'pdf'], maxMB: 10 };

  var STEPS = [
    /* ---------------------------------------------------------------- 1 */
    {
      id: 'eligibility',
      title: 'Eligibility check',
      why: 'These four questions tell us whether you can apply this year, so you don’t spend time on a form you can’t submit.',
      gate: true,
      fields: [
        {
          id: 'level',
          label: 'Which describes you in the 2026/2027 session?',
          type: 'radio', required: true,
          options: [
            { value: 'unilag100', label: '100L at the University of Lagos' },
            { value: 'unilag_de200', label: '200L Direct Entry at the University of Lagos' },
            { value: 'medilag200', label: '200L at the College of Medicine (Idi-Araba)' },
            { value: 'neither', label: 'Neither' }
          ],
          endsOn: ['neither']
        },
        {
          id: 'registered',
          label: 'Are you registered for the 2026/2027 session?',
          type: 'radio', required: true, options: YES_NO, endsOn: ['No']
        },
        {
          id: 'born_again',
          label: 'Are you a Christian? Are you born again?',
          type: 'radio', required: true, options: YES_NO, endsOn: ['No']
        },
        {
          id: 'mentorship',
          label: 'Are you open to mentorship and discipleship?',
          type: 'radio', required: true, options: YES_NO, endsOn: ['No']
        }
      ]
    },

    /* ---------------------------------------------------------------- 2 */
    {
      id: 'opportunities',
      title: 'Select your scholarship categories',
      why: 'The Hope Nation Church Scholarship offers three categories of support. Select the categories you would like to be considered for, then rank them in order of preference.',
      fields: [
        {
          id: 'opportunities',
          label: 'Which categories would you like to be considered for?',
          type: 'checkboxes', required: true, options: OPPORTUNITIES,
          help: 'Select all that apply. You may receive only one award.'
        },
        {
          id: 'ranking',
          label: 'Rank your selected categories in order of preference.',
          type: 'ranking', required: true,
          showIf: { field: 'opportunities', countAtLeast: 2 },
          help: 'Your first choice is the category you would most like to receive. Your preferences will be considered during the selection process.'
        },
        {
          id: 'track_first',
          label: 'Internship track: first choice',
          type: 'select', required: true, options: TRACKS, showIf: INTERNSHIP
        },
        {
          id: 'track_second',
          label: 'Internship track: second choice',
          type: 'select', required: false, options: TRACKS, showIf: INTERNSHIP,
          excludeValueOf: 'track_first',
          validation: { differsFrom: 'track_first' }
        }
      ]
    },

    /* ---------------------------------------------------------------- 3 */
    {
      id: 'about',
      title: 'About you',
      why: 'So we can identify your application and reach you if you are shortlisted.',
      fields: [
        {
          id: 'full_name', label: 'Full name (as on your school records)',
          type: 'text', required: true, autocomplete: 'name',
          validation: { maxLength: 100 }
        },
        {
          id: 'matric_number', label: 'Matriculation number',
          type: 'text', required: false,
          help: 'Leave this blank if you don’t have one yet. We use it to catch duplicate applications.',
          validation: { maxLength: 30 },
          duplicateKey: true
        },
        {
          id: 'phone', label: 'Phone number',
          type: 'tel', required: true, autocomplete: 'tel', inputmode: 'numeric',
          placeholder: '08012345678',
          help: '11 digits, starting with 0. We will call shortlisted applicants on this number.',
          validation: { phoneNG: true },
          duplicateKey: true
        },
        {
          id: 'whatsapp', label: 'WhatsApp number',
          type: 'tel', required: true, inputmode: 'numeric',
          placeholder: '08012345678',
          sameAs: 'phone', sameAsLabel: 'Same as phone number',
          validation: { phoneNG: true }
        },
        {
          id: 'email', label: 'Email address',
          type: 'email', required: true, autocomplete: 'email',
          help: 'Your confirmation is sent here.',
          validation: { email: true },
          duplicateKey: true
        },
        {
          id: 'gender', label: 'Gender',
          type: 'radio', required: true,
          help: 'Helps us match you with a mentor and discipler.',
          options: [{ value: 'Male', label: 'Male' }, { value: 'Female', label: 'Female' }]
        },
        {
          id: 'residence', label: 'Hall of residence or area where you live',
          type: 'text', required: true,
          validation: { maxLength: 120 }
        }
      ]
    },

    /* ---------------------------------------------------------------- 4 */
    {
      id: 'studies',
      title: 'Your studies',
      why: 'So the panel knows what you study and can check your academic standing.',
      fields: [
        {
          id: 'faculty', label: 'Faculty',
          type: 'select', required: true, options: FACULTIES,
          help: 'Faculty list to be confirmed with the University of Lagos.'
        },
        {
          id: 'department', label: 'Department / course of study',
          type: 'text', required: true,
          validation: { maxLength: 120 }
        },

        /* 100L and Direct Entry 200L at Unilag */
        {
          id: 'jamb_number', label: 'JAMB UTME or DE Reg No.',
          type: 'text', required: true, showIf: UNILAG_ANY,
          help: 'Your JAMB UTME registration number, or your Direct Entry (DE) registration number.',
          validation: { jamb: true },
          duplicateKey: true
        },
        {
          id: 'utme_score', label: 'UTME score',
          type: 'number', required: true, showIf: UNILAG_100, inputmode: 'numeric',
          help: 'A number from 0 to 400.',
          validation: { min: 0, max: 400, integer: true }
        },
        {
          id: 'entry_qualification', label: 'Entry qualification',
          type: 'select', required: false, requiredIf: UNILAG_DE, showIf: UNILAG_ANY,
          help: 'Required for Direct Entry students. 100L students can choose UTME or leave it blank.',
          options: opts(['UTME', 'A-Level', 'JUPEB', 'IJMBE', 'ND', 'NCE', 'Other'])
        },
        {
          id: 'entry_result', label: 'Entry qualification result (grades or points)',
          type: 'text', required: false, showIf: UNILAG_ANY,
          help: 'Optional. For example, “JUPEB: 13 points”.',
          validation: { maxLength: 80 }
        },

        /* 200L Medilag */
        {
          id: 'cgpa', label: '100L CGPA',
          type: 'number', required: true, showIf: MEDILAG_200, inputmode: 'decimal',
          help: 'A number from 0.00 to 5.00, as on your portal printout.',
          validation: { min: 0, max: 5, decimals: 2 }
        }
      ]
    },

    /* ---------------------------------------------------------------- 5 */
    {
      id: 'situation',
      title: 'Your situation',
      why: 'This helps the panel understand your need. We never ask for income figures.',
      showIf: FEES_OR_LAPTOP,
      fields: [
        {
          id: 'fee_payer', label: 'Who usually pays your school fees?',
          type: 'radio', required: true, showIf: FEES_OR_LAPTOP,
          options: opts(['Both parents', 'One parent', 'Guardian or relative', 'Myself', 'Other'])
        },
        {
          id: 'payer_occupation', label: 'What does that person do for a living?',
          type: 'text', required: true, showIf: FEES_OR_LAPTOP,
          validation: { maxLength: 120 }
        },
        {
          id: 'dependants',
          label: 'How many children or dependants does that person support in school right now (including you)?',
          type: 'number', required: true, inputmode: 'numeric', showIf: FEES_OR_LAPTOP,
          help: 'Count yourself too, so the smallest answer is 1.',
          validation: { min: 1, max: 20, integer: true }
        },
        {
          id: 'works', label: 'Do you work to support yourself while studying?',
          type: 'radio', required: true, options: YES_NO, showIf: FEES_OR_LAPTOP
        },
        {
          id: 'works_details', label: 'Briefly, what do you do?',
          type: 'text', required: true,
          showIf: { all: [FEES_OR_LAPTOP, { field: 'works', is: 'Yes' }] },
          validation: { maxLength: 200 }
        },

        /* School fees only */
        {
          id: 'total_fees', label: 'Total school fees for next session (₦)',
          type: 'money', required: true, showIf: FEES,
          help: 'Numbers only, for example 180,000.',
          validation: { min: 1 }
        },
        {
          id: 'paid_status', label: 'How much have you paid so far?',
          type: 'radio', required: true, showIf: FEES,
          options: opts(['Nothing', 'Part', 'All'])
        },
        {
          id: 'outstanding', label: 'Amount still outstanding (₦)',
          type: 'money', required: true,
          showIf: { all: [FEES, { field: 'paid_status', is: 'Part' }] },
          help: 'Numbers only. It can’t be more than the total fees.',
          validation: { min: 1, lessOrEqualTo: 'total_fees' }
        },
        {
          id: 'other_scholarship',
          label: 'Are you receiving any other scholarship, grant or bursary this session?',
          type: 'radio', required: true, options: YES_NO, showIf: FEES
        },
        {
          id: 'other_scholarship_details', label: 'Tell us about it',
          type: 'text', required: true,
          showIf: { all: [FEES, { field: 'other_scholarship', is: 'Yes' }] },
          help: 'Who gives it and roughly how much it covers.',
          validation: { maxLength: 200 }
        },

        /* Laptop only */
        {
          id: 'laptop_have', label: 'Do you have a laptop?',
          type: 'radio', required: true, showIf: LAPTOP,
          options: opts(['No', 'I share or borrow one', 'Yes, but it’s faulty', 'Yes, a working one'])
        },
        {
          id: 'laptop_help', label: 'How would a laptop help your studies?',
          type: 'textarea', required: true, rows: 5, showIf: LAPTOP,
          validation: { wordsMin: 30, wordsMax: 100 }
        },

        {
          id: 'extra_info',
          label: 'Is there anything else about your situation you want the panel to know?',
          type: 'textarea', required: false, rows: 5, showIf: FEES_OR_LAPTOP,
          help: 'Optional. Up to 150 words.',
          validation: { wordsMax: 150 }
        }
      ]
    },

    /* ---------------------------------------------------------------- 6 */
    {
      id: 'internship',
      title: 'Internship',
      why: 'So the panel can see your interest and experience in your chosen track.',
      showIf: INTERNSHIP,
      fields: [
        {
          id: 'track_why', label: 'Why does your first-choice track interest you?',
          type: 'textarea', required: true, rows: 6,
          validation: { wordsMin: 30, wordsMax: 120 }
        },
        {
          id: 'track_experience', label: 'How much experience do you have in this area?',
          type: 'radio', required: true,
          options: [
            { value: 'None yet', label: 'None yet' },
            { value: 'Some', label: 'Some (self-taught or a course)' },
            { value: 'A lot', label: 'A lot (paid or regular work)' }
          ]
        },
        {
          id: 'track_done', label: 'Tell us about anything you’ve done in this area',
          type: 'textarea', required: false, rows: 4,
          help: 'Optional. Up to 100 words.',
          validation: { wordsMax: 100 }
        },
        {
          id: 'portfolio_url',
          label: 'Link to samples of your work (Instagram, Behance, Google Drive, portfolio)',
          type: 'url', required: false, placeholder: 'https://',
          help: 'Optional. Especially useful for Photography & Videography, Graphics Design and Fashion.',
          validation: { url: true }
        },
        {
          id: 'commit_schedule', label: 'Are you willing to regularly meet with your mentor?',
          type: 'radio', required: true, options: YES_NO,
          softNote: {
            on: 'No',
            text: 'Thank you for being honest. You can still apply. The panel will keep this in mind, and it won’t stop your application.'
          }
        }
      ]
    },

    /* ---------------------------------------------------------------- 7 */
    {
      id: 'story',
      title: 'Your story',
      why: 'Your written answers help the panel get to know you.',
      helper: 'Write in your own words. Honesty matters more than polish.',
      fields: [
        {
          id: 'story_change', label: 'What would this scholarship change for you?',
          type: 'textarea', required: true, rows: 10,
          validation: { wordsMin: 150, wordsMax: 250 }
        },
        {
          id: 'story_mentoring',
          label: 'In what area of your life would you like to be mentored?',
          type: 'textarea', required: true, rows: 6,
          validation: { wordsMin: 30, wordsMax: 120 }
        },
        {
          id: 'story_faith', label: 'Tell us briefly about your Christian faith.',
          type: 'textarea', required: true, rows: 6,
          validation: { wordsMin: 50, wordsMax: 150 }
        }
      ]
    },

    /* ---------------------------------------------------------------- 8 */
    {
      id: 'documents',
      title: 'Referees and documents',
      why: 'Both referees may be contacted if you are shortlisted, and your documents help us check your answers.',
      fields: [
        { id: 'h_ref1', type: 'heading', label: 'Referee 1: your parent or guardian', help: 'Please let your referees know that they may be contacted as part of the application process.' },
        {
          id: 'guardian_name', label: 'Full name',
          type: 'text', required: true, validation: { maxLength: 100 }
        },
        {
          id: 'guardian_relationship', label: 'Relationship to you',
          type: 'radio', required: true,
          options: [{ value: 'Parent', label: 'Parent' }, { value: 'Guardian', label: 'Guardian' }]
        },
        {
          id: 'guardian_phone', label: 'Phone number',
          type: 'tel', required: true, inputmode: 'numeric', placeholder: '08012345678',
          help: '11 digits, starting with 0. It must be different from your other referee’s number and your own.',
          validation: { phoneNG: true, distinctPhone: 'guardian_phone' }
        },
        {
          id: 'guardian_email', label: 'Email',
          type: 'email', required: false, help: 'Optional.', validation: { email: true }
        },

        { id: 'h_ref2', type: 'heading', label: 'Referee 2: one other referee' },
        {
          id: 'other_name', label: 'Full name',
          type: 'text', required: true, validation: { maxLength: 100 }
        },
        {
          id: 'other_relationship', label: 'Relationship to you',
          type: 'text', required: true,
          help: 'For example, pastor, lecturer or mentor.',
          validation: { maxLength: 60 }
        },
        {
          id: 'other_phone', label: 'Phone number',
          type: 'tel', required: true, inputmode: 'numeric', placeholder: '08012345678',
          help: '11 digits, starting with 0. It must be different from your parent or guardian’s number and your own.',
          validation: { phoneNG: true, distinctPhone: 'other_phone' }
        },
        {
          id: 'other_email', label: 'Email',
          type: 'email', required: false, help: 'Optional.', validation: { email: true }
        },

        { id: 'h_uploads', type: 'heading', label: 'Documents' },
        /* Uploads. Files are held in memory only in the prototype. */
        {
          id: 'file_id', label: 'Student ID card or admission letter',
          type: 'file', required: true,
          help: 'No student ID yet? Upload your admission letter. JPG, PNG or PDF, max 10MB.',
          validation: DOC_10MB
        },
        {
          id: 'file_entry_result', label: 'Entry qualification result (UTME, A-Level, JUPEB, IJMBE, ND or similar)',
          type: 'file', required: true, showIf: UNILAG_ANY,
          help: '100L students: your JAMB UTME result slip. Direct Entry students: your A-Level, JUPEB, IJMBE, ND or similar result. JPG, PNG or PDF, max 10MB.', validation: DOC_10MB
        },
        {
          id: 'file_de_slip', label: 'JAMB Direct Entry slip',
          type: 'file', required: false, showIf: UNILAG_DE,
          help: 'Optional. Upload this if you have one. JPG, PNG or PDF, max 10MB.', validation: DOC_10MB
        },
        {
          id: 'file_result', label: '100L result or portal printout showing your CGPA',
          type: 'file', required: true, showIf: MEDILAG_200,
          help: 'JPG, PNG or PDF, max 10MB.', validation: DOC_10MB
        },
        {
          id: 'file_fees', label: '2026/2027 school fees invoice or portal printout',
          type: 'file', required: true, showIf: FEES,
          help: 'JPG, PNG or PDF, max 10MB.', validation: DOC_10MB
        },
        {
          id: 'file_passport', label: 'Passport photograph',
          type: 'file', required: true, camera: 'user',
          help: 'A recent photo of your face. JPG or PNG, max 5MB.',
          validation: { accept: ['jpg', 'png'], maxMB: 5 }
        }
      ]
    },

    /* ---------------------------------------------------------------- 9 */
    {
      id: 'review',
      title: 'Review and submit',
      why: 'Check everything carefully. You can’t edit your application after you submit.',
      review: true,
      fields: [
        {
          id: 'decl_true', type: 'checkbox', required: true,
          label: 'I confirm that the information and documents I have provided are true and complete. I understand that false information will disqualify me, even after an award is made.'
        },
        {
          id: 'decl_terms', type: 'checkbox', required: true,
          label: 'I have read and accept the terms and conditions.',
          linkText: 'terms and conditions', linkHref: 'index.html#terms'
        },
        {
          id: 'decl_commitment', type: 'checkbox', required: true,
          label: 'I understand that, if selected, I will meet regularly with my assigned mentor and discipler within the school compound, and that the school fees award is renewed each session only if I keep a CGPA of at least 3.80 and meet with my mentor and discipler as scheduled.'
        },
        {
          id: 'decl_data', type: 'checkbox', required: true,
          label: 'I agree that The Hope Nation Church may use my information to assess this application and contact me about it. My information will not be shared outside the scholarship panel.'
        },
        {
          id: 'opt_events', type: 'checkbox', required: false, optional: true,
          label: 'I would like to hear about other events from The Hope Nation Church and Hope City Fellowship.'
        },
        {
          id: 'heard_from', label: 'How did you hear about this scholarship?',
          type: 'select', required: false,
          help: 'Optional.',
          options: opts(['Flyer', 'WhatsApp', 'Friend', 'Church', 'Billboard', 'Social media', 'Other'])
        }
      ]
    }
  ];

  window.HN_FORM = {
    steps: STEPS,
    opportunities: OPPORTUNITIES,
    tracks: TRACKS
  };
})();
