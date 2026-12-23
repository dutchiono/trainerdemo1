import "server-only";
import { prisma } from "@/lib/prisma";

/** The workout and profile pages share this bounded, client-scoped history. */
export function clientWorkoutHistory(clientId:string,limit=30,currentAssignmentId?:string|null) {
  return prisma.workoutSession.findMany({
    where:{programAssignment:{clientId},...(currentAssignmentId?{OR:[{programAssignmentId:{not:currentAssignmentId}},{sourceDayNumber:null}]}:{}),status:{in:["COMPLETED","IN_PROGRESS","SKIPPED"]}},
    orderBy:[{updatedAt:"desc"},{id:"desc"}],take:limit,
    select:{id:true,programAssignmentId:true,assignedWorkoutTemplateId:true,workoutTemplateId:true,weekNumber:true,sourceDayNumber:true,status:true,startedAt:true,completedAt:true,updatedAt:true,painLevel:true,
      assignedWorkoutTemplate:{select:{name:true,_count:{select:{exercises:true}}}},
      workoutTemplate:{select:{name:true,_count:{select:{exercises:true}}}},
      programAssignment:{select:{templateSnapshot:true,program:{select:{name:true}}}},
      results:{select:{id:true,completed:true,actualSets:true,actualReps:true,load:true,assignedWorkoutExercise:{select:{movement:true}},workoutExercise:{select:{movement:true}}}}
    },
  });
}
