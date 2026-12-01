export type TrainingExerciseSnapshot = {
  movement: string;
  sets?: string;
  reps?: string;
  target?: string;
  intensity?: string;
  intensityDescription?: string;
  rest?: string;
  cues?: string;
  intent?: string;
  sourceRow: number;
};

export type WorkoutSnapshot = {
  name: string;
  dayLabel: string;
  scheduledDays: number[];
  sessionFocus: string;
  bodyFocus: string;
  purpose: string;
  sourceRow: number;
  exercises: TrainingExerciseSnapshot[];
};

export const trainingSnapshot = {
  sourceSpreadsheetId: "1DTPBG47-BaMy5z_N-5PEm2-bCgIlSRy_b0Wy9Y4vlhY",
  sourceSheetId: 461415603,
  sourceRange: "B2:L49",
  phaseName: "Clean Slate",
  durationWeeks: 4,
  description: "Cut body fat, lock in habits, and build a training foundation.",
  phaseOverview: "An initial reboot to cut body fat, lock in your habits, and lay a foundation to build from. This is how you live now—make it as frictionless as possible.",
  phaseGoal: "Clean up diet, commit to the training plan, and implement the daily habits you know are good for you.",
  sessionFocusGuide: [
    { name: "Practice", intent: "Retrain movement patterns. Quality of movement over quantity lifted.", purpose: "Skill Acquisition" },
    { name: "Condition", intent: "Tax the full system. Use these days to become more athletic.", purpose: "Increase Cardio / Work Capacity" },
    { name: "Strength", intent: "Higher-intensity practice. Get exposed to and comfortable with larger stressors.", purpose: "Progressive Overload" },
    { name: "Recover", intent: "Find what feels good and enjoy what you are doing. Proactive recovery for heavier sessions to come.", purpose: "Manage Fatigue" },
  ],
  intensityGuide: [
    { name: "Regenerate", intent: "Recovery focused. Break a sweat and feel good when you are done.", purpose: "Allow CNS to Recover" },
    { name: "Build", intent: "Practice your craft. Use a heavier session without aiming at a personal best; leave some in the tank.", purpose: "Training Performance" },
    { name: "Refine", intent: "Focus on contraction, full range of motion, and movement quality over quantity. Embrace the pump.", purpose: "Improve Mind-Muscle Connection" },
    { name: "Perform", intent: "Go after a personal best. Treat this as a game-day setting.", purpose: "Test Current Form" },
    { name: "Grit", intent: "Embrace difficult work and practice mental fortitude.", purpose: "Improve Cardio Capacity and Mental Toughness" },
    { name: "Analyze", intent: "Focus on what you feel and how your body moves.", purpose: "Increase Body Awareness" },
  ],
  workouts: [
    {
      name: "Practice · Full Body",
      dayLabel: "Days 1 & 4",
      scheduledDays: [1, 4],
      sessionFocus: "Practice",
      bodyFocus: "Full Body",
      purpose: "Skill Acquisition",
      sourceRow: 3,
      exercises: [
        { movement: "Ab Wheel Rollout", sets: "2-3", reps: "10", target: "RIR 2", intensity: "Refine", intensityDescription: "Improve mind-muscle connection", rest: "60 seconds", cues: "Stay balanced. Minimize favoritism in the movement and lean into the challenge.", intent: "Activate the full chain from hips through hands while building stability in the shoulders, core, and hips.", sourceRow: 4 },
        { movement: "Weighted Sled Drag (or Push) Suicides", sets: "2", reps: "2", intensity: "Grit", intensityDescription: "Improve cardio capacity and mental toughness", rest: "2-3 minutes", cues: "25 feet down and back is one rep.", intent: "Fully extend each leg like a speed skater or single-leg vertical jump.", sourceRow: 6 },
        { movement: "Barbell Squat", sets: "3", reps: "3-5 one day; 8-10 another", target: "RIR 2", intensity: "Build", intensityDescription: "Training performance", rest: "30 seconds", cues: "Control the descent and explode up. Load the full foot and toes.", intent: "Practice proper movement under meaningful weight.", sourceRow: 8 },
        { movement: "KB Swing into Upright Pull", sets: "2", reps: "15 each arm", target: "RIR 2", intensity: "Build", intensityDescription: "Training performance", rest: "30 seconds", cues: "Single-arm swing followed by an upright row on the rebound.", intent: "Train the posterior chain and coordinate the upper and lower body.", sourceRow: 10 },
        { movement: "Bicep Curl into Shoulder Press", sets: "1", reps: "10 each arm", target: "RIR 2", intensity: "Build", intensityDescription: "Training performance", rest: "60 seconds", cues: "Traditional curl into a single-arm shoulder press.", intent: "Stimulate the arm and shoulder joint to support shoulder health.", sourceRow: 12 },
        { movement: "Pullups or Lat Pulldown", sets: "1", reps: "15", target: "RIR 2", intensity: "Build", intensityDescription: "Training performance", rest: "60 seconds", cues: "Load the full hand and pull through the hands and shoulders.", intent: "Build back and arm strength for general function.", sourceRow: 14 },
        { movement: "Hanging Leg Raise", sets: "As needed", reps: "50-100", intensity: "Build", intensityDescription: "Training performance", cues: "Quality reps at a steady pace in as few sets as possible.", intent: "Strengthen the hips and improve connection with the lower abs.", sourceRow: 16 },
      ],
    },
    {
      name: "Condition · Sandbag",
      dayLabel: "Day 2",
      scheduledDays: [2],
      sessionFocus: "Condition",
      bodyFocus: "Sandbag",
      purpose: "Increase Cardio / Work Capacity",
      sourceRow: 18,
      exercises: [
        { movement: "PT Warmup", sets: "2", reps: "2", intensity: "Build", intensityDescription: "Training performance", rest: "60 seconds", cues: "2 quadruped walkouts, 2 quadruped DB slides each side, and 2 split-RDL stance KB rotations each side. Perform barefoot.", intent: "Move slowly, notice the sensations, keep the head relaxed, and let the core stabilize.", sourceRow: 19 },
        { movement: "Bunny Hops", sets: "2", reps: "2 meters", intensity: "Build", intensityDescription: "Training performance", rest: "60 seconds", cues: "Use a vertical-jump stance and only jump as far as you can land under control.", intent: "Train the hips and ankles through a controlled deep landing.", sourceRow: 21 },
        { movement: "Sandbag 50 ft Carry Heart Shock", sets: "5", reps: "1", target: "200+", intensity: "Build", intensityDescription: "Training performance", rest: "60 seconds", cues: "Grip with the whole hand, row into the back, and use quick clean feet.", intent: "Build confidence picking up and carrying odd objects under full-body load.", sourceRow: 23 },
        { movement: "Standing Pin Press", sets: "2", reps: "20", target: "100", intensity: "Build", intensityDescription: "Training performance", rest: "60 seconds", cues: "Start at eyebrow height. Dead-stop each rep and hold full extension for two seconds.", intent: "Press through the center of the hand with elbows forward; expect upper-back and arm fatigue.", sourceRow: 25 },
        { movement: "Bodyweight Lunges", sets: "1", reps: "100", intensity: "Analyze", intensityDescription: "Increase body awareness", rest: "60 seconds", cues: "Load the full foot and feel the hip rather than the knee.", intent: "Restore movement through the feet, ankles, knees, and hips after hard work.", sourceRow: 27 },
      ],
    },
    {
      name: "Recover · Full Body",
      dayLabel: "Day 3",
      scheduledDays: [3],
      sessionFocus: "Recover",
      bodyFocus: "Full Body",
      purpose: "Manage Fatigue",
      sourceRow: 29,
      exercises: [
        { movement: "PT Warmup", sets: "2", reps: "2", intensity: "Build", intensityDescription: "Training performance", rest: "60 seconds", cues: "2 quadruped walkouts, 2 quadruped DB slides each side, and 2 split-RDL stance KB rotations each side. Perform barefoot.", intent: "Move slowly, notice the sensations, keep the head relaxed, and let the core stabilize.", sourceRow: 30 },
        { movement: "Calisthenic Mega Trio (Triana)", sets: "2", reps: "2 meters", intensity: "Regenerate", intensityDescription: "Allow CNS to recover", rest: "60 seconds", cues: "2 90/90 pullups, 4 pec/serratus dips, and 2 split-squat fake tosses each side.", intent: "Explore ribcage access, control, and performance.", sourceRow: 32 },
        { movement: "Sled Push into Pull", sets: "8", reps: "4", intensity: "Build", intensityDescription: "Training performance", rest: "90 seconds", cues: "Push with extended arms, hurry back, then pull the sled by rope.", intent: "Cycle full-body movement with lower-intensity cardio and grip training.", sourceRow: 34 },
        { movement: "Man-Makers with DBs", sets: "3", reps: "12", target: "RIR 2", intensity: "Build", intensityDescription: "Training performance", rest: "90 seconds", cues: "Explore rowing and spine/ribcage rotation.", intent: "Support upper-body health while allowing variation through the hips.", sourceRow: 36 },
        { movement: "Cossack Slides", sets: "3", reps: "10", intensity: "Build", intensityDescription: "Training performance", rest: "90 seconds", cues: "Sit toward squat depth while maintaining balance and a stable stance.", intent: "Move the hips, knees, and feet through challenging low-intensity ranges.", sourceRow: 38 },
      ],
    },
    {
      name: "Strength · Press Focused",
      dayLabel: "Day 5",
      scheduledDays: [5],
      sessionFocus: "Strength",
      bodyFocus: "Press Focused",
      purpose: "Progressive Overload",
      sourceRow: 40,
      exercises: [
        { movement: "Ab Wheel Rollout", sets: "2-3", reps: "10", intensity: "Refine", intensityDescription: "Improve mind-muscle connection", rest: "60 seconds", cues: "Stay balanced. Minimize favoritism in the movement and lean into the challenge.", intent: "Activate the full chain from hips through hands while building stability.", sourceRow: 41 },
        { movement: "Pushups", sets: "2", reps: "20 regular; 10 Mike Tyson", intensity: "Refine", intensityDescription: "Improve mind-muscle connection", rest: "60 seconds", cues: "Focus on upper-body connection across both pushup variations.", intent: "Wake up the upper body and build confidence in the hands and shoulders.", sourceRow: 43 },
        { movement: "Primary Press", sets: "5", reps: "3-5", target: "RIR 2", intensity: "Build", intensityDescription: "Training performance", rest: "90 seconds", cues: "Ascend in triples, reaching 2-3 top triples within five working sets.", intent: "Practice competition-style pressing and effective full-body use.", sourceRow: 45 },
        { movement: "Deadlift", sets: "4", reps: "7", target: "RIR 2", intensity: "Build", intensityDescription: "Training performance", rest: "90 seconds", cues: "Choose a weight you could do for 10, though it would be difficult.", intent: "Practice expansion and refined movement with challenging, achievable loading.", sourceRow: 47 },
        { movement: "Shoulders & Arms — Sort Of", sets: "3", reps: "15", target: "RPE 7", intensity: "Build", intensityDescription: "Training performance", rest: "90 seconds", cues: "Torch press, rear-delt fly, standing overhead press, and slow tricep pressdown.", intent: "Support upper-body health and function while pursuing movements that feel productive.", sourceRow: 49 },
      ],
    },
  ] satisfies WorkoutSnapshot[],
};
