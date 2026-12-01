type ExerciseSeed = { name: string; focus: string; role: string; subcategory: string };

const rows = (focus: string, role: string, subcategory: string, names: string[]): ExerciseSeed[] => names.map((name) => ({ name, focus, role, subcategory }));

export const exerciseLibrarySeed: ExerciseSeed[] = [
  ...rows("Push", "Primary", "Horizontal Push", ["Bench Press", "Incline Bench Press", "Close-Grip Bench Press", "Dumbbell Bench Press", "Overhead Press", "Push Press", "Log Press", "Weighted Dip"]),
  ...rows("Push", "Secondary", "Horizontal Push", ["Incline Dumbbell Press", "Dumbbell Shoulder Press", "Machine Chest Press", "Push-Up", "Landmine Press", "Cable Fly", "Lateral Raise", "Triceps Pushdown", "Overhead Triceps Extension", "Skull Crusher", "Bench Dip"]),
  ...rows("Push", "Warm-Up", "Activation", ["Band Pull-Apart", "Scapular Push-Up", "Arm Circles", "Thoracic Spine Rotation", "Band Shoulder Dislocate", "Easy Bike (5 minutes)"]),
  ...rows("Pull", "Primary", "Hinge", ["Deadlift", "Trap Bar Deadlift", "Romanian Deadlift", "Sumo Deadlift", "Rack Pull"]),
  ...rows("Pull", "Primary", "Horizontal Pull", ["Barbell Row", "Pendlay Row", "Weighted Pull-Up"]),
  ...rows("Pull", "Secondary", "Vertical Pull", ["Lat Pulldown", "Chin-Up", "Seated Cable Row", "One-Arm Dumbbell Row", "Chest-Supported Row", "Face Pull", "Rear Delt Fly", "Straight-Arm Pulldown"]),
  ...rows("Pull", "Secondary", "Biceps", ["Barbell Shrug", "Barbell Curl", "Hammer Curl"]),
  ...rows("Pull", "Warm-Up", "Mobility", ["Back Extension", "Cat-Cow", "Dead Hang", "Glute Bridge", "Hip Hinge with Dowel", "Band Pull-Apart", "Easy Bike (5 minutes)"]),
  ...rows("Legs", "Primary", "Squat", ["Back Squat", "Front Squat", "Safety Bar Squat", "Box Squat", "Zercher Squat"]),
  ...rows("Legs", "Secondary", "Single-Leg", ["Leg Press", "Hack Squat", "Bulgarian Split Squat", "Walking Lunge", "Step-Up", "Romanian Deadlift", "Hip Thrust", "Leg Curl", "Leg Extension", "Standing Calf Raise", "Seated Calf Raise"]),
  ...rows("Legs", "Secondary", "Core", ["Hanging Leg Raise", "Ab Wheel Rollout"]),
  ...rows("Legs", "Warm-Up", "Mobility", ["Bodyweight Squat", "Goblet Squat (light)", "Glute Bridge", "Hip 90/90", "Leg Swings", "Easy Bike (5 minutes)"]),
  ...rows("Full Body", "Primary", "Olympic/Explosive", ["Trap Bar Deadlift", "Back Squat", "Front Squat", "Bench Press", "Overhead Press", "Barbell Row", "Power Clean", "Log Clean and Press"]),
  ...rows("Full Body", "Secondary", "Carry", ["Farmers Carry", "Sandbag Carry", "Yoke Walk"]),
  ...rows("Full Body", "Secondary", "Conditioning", ["Kettlebell Swing", "Goblet Squat", "One-Arm Dumbbell Row", "Push-Up", "Pull-Up", "Walking Lunge", "Plank", "Sled Push", "Medicine Ball Slam", "Jump Rope (3 minutes)"]),
  ...rows("Full Body", "Warm-Up", "Warm-Up Cardio", ["World's Greatest Stretch", "Inchworm", "Bodyweight Squat", "Band Pull-Apart", "Easy Bike (5 minutes)"]),
  ...rows("Full Body", "Secondary", "Conditioning", ["Weighted Sled Drag (or Push) Suicides", "KB Swing into Upright Pull", "Bicep Curl into Shoulder Press", "Pullups or Lat Pulldown", "PT Warmup", "Bunny Hops", "Sandbag 50 ft Carry Heart Shock", "Standing Pin Press", "Bodyweight Lunges", "Calisthenic Mega Trio (Triana)", "Sled Push into Pull", "Man-Makers with DBs", "Cossack Slides", "Pushups", "Primary Press", "Shoulders & Arms — Sort Of"]),
];
